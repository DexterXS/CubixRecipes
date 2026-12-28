"""Local bridge integration. No real network, staff database or Telegram messages."""
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch, Mock
from datetime import datetime, timezone, timedelta
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.staff_telegram import make_staff_telegram_router, PREFIX, SERVICE_PATHS
from app.staff import store as domain, source
from app.staff.telegram_bridge import BridgeStore, state_read, state_write, setmeta, quiet_until
from app.staff.telegram_jobs import system_job
from app.staff.telegram_migration import preview_migration,apply_migration

SECRET="test-bridge-secret-not-a-real-credential-0000000000"
HEAD={'X-Staff-Bot-Secret':SECRET}
STAFF=['tab:staff','staff:request']
MANAGE=STAFF+['staff:manage','staff:discipline','staff:days','staff:balance','staff:logs','staff:promote','staff:review']
ROOT={'id':1,'email':'root@example.test','is_root_admin':True,'role':'admin','permissions':MANAGE,'identity':{'status':'verified','server':'hitech','nickname':'Root'}}
MGR={'id':2,'email':'manager@example.test','is_root_admin':False,'role':'admin','permissions':MANAGE,'identity':{'status':'verified','server':'hitech','nickname':'Manager'}}
MEMBER={'id':3,'email':'player@example.test','is_root_admin':False,'role':'helper','permissions':STAFF,'identity':{'status':'verified','server':'hitech','nickname':'Example'}}
MOBILE={'id':4,'email':'mobile@example.test','is_root_admin':False,'role':'moderator','permissions':STAFF,'identity':{'status':'verified','server':'hitech-mobile','nickname':'Mobile'}}
USERS={x['id']:x for x in (ROOT,MGR,MEMBER,MOBILE)}
CLAIMS=[{'email':x['email'],'nickname':x['identity']['nickname'],'server':x['identity']['server']} for x in (MGR,MEMBER,MOBILE)]
def sample(warnings='-',balance=7):
    h=list(source.SHEET_HEADERS)
    return {'roster':[['HiTech-Multi #1'],h,[0,'Админ','Manager','-','','=1','-','∞','∞',''],
      [balance,'Хелпер','Example','2026-10-01','','=1',warnings,0,0,'redacted-contact'],
      ['HiTech Mobile #1'],h,[3,'Модератор','Mobile','2026-10-01','','=1','-',0,0,'']],
      'logs':[[],[],[],[],list(source.LOG_HEADERS),[],[],[],[1,'2026-10-02','Example','История','old','Manager']]}
class Auth:
    def get_user(self,id):return USERS.get(id)
    def verified_staff_identities(self):return CLAIMS
    def list_users(self):return list(USERS.values())

class Tests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.directory=Path(self.temp.name);self.db=BridgeStore(self.directory/'personnel.sqlite3')
        self.db.personnel.change(0,lambda s:domain.apply_sync(s,sample(),ROOT,domain.digest(sample())))
        def bind(s):
            for id,u in [('HiTech:manager',MGR),('HiTech:example',MEMBER),('HiTech-Mobile:mobile',MOBILE)]:
                p=s['members'][id];p['email']=u['email'];p['manager']=u is MGR
        self.db.personnel.change(1,bind)
        self.env=patch.dict(os.environ,{'STAFF_TELEGRAM_BRIDGE_SECRET':SECRET,'STAFF_TELEGRAM_BRIDGE_ENABLED':'true','STAFF_TELEGRAM_AUTOMATION_ENABLED':'true','STAFF_SHEET_READ_CREDENTIALS':'{}','STAFF_SHEET_ID':'mock-sheet','STAFF_SHEET_DIRECT_ENABLED':'true'},clear=False)
        self.env.start();self.addCleanup(self.env.stop)
        self.auth=Auth()
        self.app=FastAPI()
        @self.app.middleware('http')
        async def auth(request:Request,call_next):
            user=request.headers.get('x-test-user')
            request.state.auth_user=USERS.get(int(user)) if user else None
            return await call_next(request)
        def resolve(auth,admin_dir,user,server_id):
            # In actual app the integrated hybrid resolver computes these grants.
            if user['id']==2 and server_id!='hitech':
                return {**user,'permissions':STAFF}
            return dict(user)
        self.app.include_router(make_staff_telegram_router(self.auth,SimpleNamespace(is_allowed=lambda u:True),self.directory,resolver=resolve))
        self.client=TestClient(self.app)
    def post(self,path,data=None,headers=HEAD):
        return self.client.post(PREFIX+path,json=data or {},headers=headers)
    def link(self,uid,tid,notify=True):
        response=self.post('/link/start',{'notifications_enabled':notify},{'x-test-user':str(uid),'X-Server-Id':USERS[uid]['identity']['server']})
        self.assertEqual(response.status_code,200,response.text)
        code=response.json()['code']
        result=self.post('/link/consume',{'telegram_id':tid,'code':code,'server_id':USERS[uid]['identity']['server']})
        self.assertEqual(result.status_code,200,result.text)
        return code
    def test_exact_secret_link_and_one_time(self):
        self.assertIn(PREFIX+'/system/change',SERVICE_PATHS);self.assertNotIn(PREFIX+'/link/start',SERVICE_PATHS)
        self.assertEqual(self.post('/resolve',{'telegram_id':91,'server_id':'hitech'},{'X-Staff-Bot-Secret':'wrong'}).status_code,401)
        self.assertEqual(self.post('/resolve',{'telegram_id':91,'server_id':'hitech'}).json(),{'linked':False})
        self.assertEqual(self.post('/link/start',{},HEAD).status_code,401)
        code=self.link(3,91)
        self.assertEqual(self.post('/link/consume',{'telegram_id':92,'code':code}).status_code,403)
        self.assertEqual(self.post('/link/start',{}, {'x-test-user':'3'}).status_code,409)
        self.assertEqual(self.client.get(PREFIX+'/link/status',headers={'x-test-user':'3'}).json()['linked'],True)
        self.assertEqual(self.post('/link/disconnect',{'telegram_id':91}).status_code,200)
        self.assertEqual(self.post('/resolve',{'telegram_id':91,'server_id':'hitech'}).json(),{'linked':False})
        with patch.dict(os.environ,{'STAFF_TELEGRAM_BRIDGE_SECRET':''}):
            self.assertEqual(self.post('/resolve',{'telegram_id':91,'server_id':'hitech'}).status_code,503)
    def test_scoped_read_and_idempotent_request(self):
        self.link(3,91);self.link(2,92);self.link(4,93)
        r=self.post('/read',{'telegram_id':91,'server_id':'hitech','sections':['members','public_roster','events','telegram_links']})
        self.assertEqual(r.status_code,200,r.text);data=r.json()
        self.assertEqual([x['id'] for x in data['members']],['HiTech:example'])
        self.assertNotIn('email',data['members'][0]);self.assertEqual(len(data['public_roster']),2)
        self.assertEqual(data['telegram_links'],{'HiTech:example':91})
        r=self.post('/read',{'telegram_id':91,'server_id':'hitech','sections':['events'],'query':'#1'})
        self.assertEqual(len(r.json()['events']),1)
        r=self.post('/read',{'telegram_id':91,'server_id':'hitech','sections':['events'],'query':'История old'})
        self.assertEqual(len(r.json()['events']),1)
        self.assertEqual(self.post('/read',{'telegram_id':91,'server_id':'hitech','member_id':'HiTech:manager'}).status_code,403)
        req={'telegram_id':91,'server_id':'hitech','revision':data['revision'],'idempotency_key':'msg:1','op':'request',
             'value':{'member_id':'HiTech:example','kind':'weekly','description':'Report'}}
        one=self.post('/change',req);self.assertEqual(one.status_code,200,one.text);rid=one.json()['result_id'];self.assertTrue(rid)
        two=self.post('/change',req);self.assertEqual(two.status_code,200,two.text);self.assertEqual(two.json()['result_id'],rid);self.assertTrue(two.json()['duplicate'])
        self.assertEqual(self.post('/change',{**req,'value':{**req['value'],'description':'Other'}}).status_code,409)
        req['idempotency_key']='msg:2';req['revision']=one.json()['revision'];req['value']['member_id']='HiTech-Mobile:mobile'
        self.assertEqual(self.post('/change',req).status_code,403)
        self.assertEqual(self.post('/change',{**req,'op':'settings'}).status_code,422)
        s=self.db.personnel.read();self.assertEqual(len(s['requests']),1);self.assertEqual(s['audit'][-1]['channel'],'telegram')
    def test_real_actor_mutation_and_outbox_exact_recipient(self):
        self.link(3,91);self.link(2,92);self.link(4,93)
        rev=self.db.personnel.read()['revision']
        mutation={'telegram_id':92,'server_id':'hitech','revision':rev,'idempotency_key':'mod:1','op':'action',
                  'value':{'member_id':'HiTech:example','kind':'warn','amount':1,'reason':'Unit test'}}
        self.assertEqual(self.post('/change',mutation).status_code,200)
        with patch.object(source,'read_direct_snapshot',side_effect=source.SourceError('mock offline')):
            tick=self.post('/tick').json()
        self.assertEqual(tick['notifications_enqueued'],1,tick)
        result=self.post('/notifications/pull',{'limit':10}).json()
        self.assertEqual(len(result['notifications']),1)
        n=result['notifications'][0];self.assertEqual(n['telegram_id'],91);self.assertNotIn('email',n['payload'])
        self.assertEqual(self.post('/notifications/pull',{}).json()['notifications'],[])
        ack={'id':n['id'],'lease_token':n['lease_token']}
        self.assertEqual(self.post('/notifications/ack',ack).status_code,200)
        self.assertTrue(self.post('/notifications/ack',ack).json()['duplicate'])
        with patch.object(source,'read_direct_snapshot',side_effect=source.SourceError('mock offline')):
            self.assertEqual(self.post('/tick').json()['notifications_enqueued'],0)
    def test_hourly_three_way_baseline_no_flood_and_conflict(self):
        self.link(3,91)
        t=1_800_000_000
        with patch.object(source,'direct_configured',return_value=True):
            token,status=self.db.tick_lease(t);self.assertEqual(status,'leased')
            p,e=source.parse_snapshot(sample());baseline=self.db.apply_source(token,p,e,t)
            self.assertEqual(baseline['status'],'baseline')
            self.assertIsNone(self.db.tick_lease(t+10)[0])
            # Local action is not written to table and hour must not revert it.
            s=self.db.personnel.read()
            self.db.personnel.change(s['revision'],lambda s:domain.action(s,ROOT,{'member_id':'HiTech:example','kind':'credit','amount':10,'reason':'Local'}))
            token,_=self.db.tick_lease(t+3600);p,e=source.parse_snapshot(sample());result=self.db.apply_source(token,p,e,t+3600)
            self.assertEqual(result['changed'],0);self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['balance'],17)
            # Table itself changed: local balance conflict preserved; warning applies.
            token,_=self.db.tick_lease(t+7200);p,e=source.parse_snapshot(sample('1 выговор',8));result=self.db.apply_source(token,p,e,t+7200)
            self.assertEqual((result['changed'],result['conflicts']),(1,1))
            s=self.db.personnel.read();self.assertEqual(s['members']['HiTech:example']['balance'],17);self.assertEqual(s['members']['HiTech:example']['warnings'],1)
            token,_=self.db.tick_lease(t+10800);p,e=source.parse_snapshot(sample('1 выговор',8));result=self.db.apply_source(token,p,e,t+10800)
            self.assertEqual(result['changed']+result['conflicts'],0)
        self.assertFalse(any(self.db.personnel.read()['settings']['write'].values()))
        self.assertEqual(self.db.personnel.read()['settings']['mode'],'sheet_to_site')
    def test_mode_disabled_and_no_direct_never_reads_legacy(self):
        with patch.object(source,'direct_configured',return_value=False),patch.object(source,'read_snapshot',side_effect=AssertionError('legacy')):
            self.assertEqual(self.post('/tick').status_code,503)
            self.assertFalse(self.client.get(PREFIX+'/link/status',headers={'x-test-user':'3'}).json()['available'])
            self.assertEqual(self.post('/link/start',{}, {'x-test-user':'3'}).status_code,503)
        s=self.db.personnel.read()
        self.db.personnel.change(s['revision'],lambda s:s['settings'].update(mode='site_only'))
        with patch.object(source,'direct_configured',return_value=True),patch.object(source,'read_direct_snapshot',side_effect=AssertionError('no read')):
            self.assertEqual(self.post('/tick').json()['status'],'mode_disabled')
    def test_lease_retry_quiet_and_revocation(self):
        t=1_800_000_000
        # direct storage fixture using past link time
        code=self.db.start_link(3,True,t-100)['code'];link=self.db.consume_code(91,code,3,t-100)
        with self.db.transaction() as c:
            s=state_read(c);s['events']['test-event']={'id':'test-event','member_id':'HiTech:example','nick':'Example','kind':'Test','description':'Notice','date_label':datetime.fromtimestamp(t,timezone.utc).isoformat(),'source':'site'};state_write(c,s)
        self.assertEqual(self.db.materialize({'HiTech:example':[link]},t),1)
        n=self.db.pull(lambda r:True,1,t)['notifications'][0]
        self.assertEqual(self.db.pull(lambda r:True,1,t)['notifications'],[])
        self.db.ack(n['id'],n['lease_token'],success=False,now=t)
        self.assertEqual(self.db.pull(lambda r:True,1,t+29)['notifications'],[])
        retry=self.db.pull(lambda r:True,1,t+30)['notifications'][0];self.assertEqual(retry['id'],n['id'])
        self.assertRaises(domain.Conflict,self.db.ack,n['id'],n['lease_token'],now=t+31)
        self.db.unlink(user_id=3,now=t+31)
        self.assertRaises(domain.Conflict,self.db.ack,retry['id'],retry['lease_token'],now=t+31)
        self.assertEqual(self.db.pull(lambda r:True,1,t+1000)['notifications'],[])
        q={'quiet_start':'22:00','quiet_end':'07:00','zone':'Europe/Berlin'}
        ts=int(datetime(2026,12,28,22,tzinfo=timezone.utc).timestamp())
        self.assertGreater(quiet_until(q,ts),ts)
    def test_direct_reader_uses_readonly_and_redacts(self):
        # Mock SDK calls exactly; no credential values or requests to Google.
        import sys
        creds=Mock();session=Mock();session.__enter__=Mock(return_value=session);session.__exit__=Mock(return_value=None)
        r1=Mock(status_code=200);r1.json.return_value={'values':sample()['roster']}
        r2=Mock(status_code=200);r2.json.return_value={'values':sample()['logs']}
        session.get.side_effect=[r1,r2]
        from types import ModuleType
        # Inject SDK stand-ins even when this isolated Python lacks Google auth.
        fake={name:ModuleType(name) for name in ('google','google.auth','google.auth.transport','google.auth.transport.requests','google.oauth2','google.oauth2.service_account')}
        make=Mock(return_value=creds)
        fake['google.oauth2.service_account'].Credentials=SimpleNamespace(from_service_account_info=make)
        fake['google.auth.transport.requests'].AuthorizedSession=Mock(return_value=session)
        with patch.dict(os.environ,{'STAFF_SHEET_READ_CREDENTIALS':'{}','STAFF_SHEET_ID':'test-only'}),patch.dict(sys.modules,fake):
            result=source.read_snapshot()
        self.assertEqual(make.call_args.kwargs['scopes'],['https://www.googleapis.com/auth/spreadsheets.readonly'])
        self.assertEqual(result['roster'][3][-1],'');self.assertEqual(session.get.call_count,2);session.post.assert_not_called()
    def test_system_salary_and_attendance_require_valid_period_online_and_once(self):
        now=int(datetime(2026,12,28,10,tzinfo=timezone.utc).timestamp())
        code=self.db.start_link(3,False,now-30*86400)['code'];link=self.db.consume_code(91,code,3,now-30*86400)
        def online(nick,server,first,last):
            a=date_parse(first);b=date_parse(last)
            return [{'day':(a+timedelta(days=i)).isoformat(),'ms':2*3600000} for i in range((b-a).days+1)]
        pay={'member_id':'HiTech:example','server_id':'hitech','job_kind':'salary','period_start':'2026-12-21','period_end':'2026-12-27'}
        r=system_job(self.db,pay,link,now=now,online=online);self.assertEqual(r['amount'],140)
        self.assertTrue(system_job(self.db,pay,link,now=now,online=online)['duplicate'])
        self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['balance'],147)
        att={**pay,'job_kind':'attendance_day','period_start':'2026-12-27','period_end':'2026-12-27','position_started':'2026-12-01'}
        r=system_job(self.db,att,link,now=now,online=online);self.assertEqual(r['status'],'awaiting_observation')
        self.assertEqual(system_job(self.db,att,link,now=now+3599,online=online)['status'],'awaiting_observation')
        r=system_job(self.db,att,link,now=now+3600,online=online);self.assertEqual(r['plus'],1);self.assertEqual(r['oral'],0)
        self.assertTrue(system_job(self.db,att,link,now=now+7200,online=online)['duplicate'])
        self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['plus'],1)
    def test_direct_credentials_preview_does_not_enable_reader_or_change_state(self):
        before=self.db.personnel.read()
        with patch.dict(os.environ,{'STAFF_SHEET_DIRECT_ENABLED':'false','STAFF_TELEGRAM_BRIDGE_ENABLED':'false'}),patch.object(source,'read_direct_snapshot',return_value=sample()):
            response=self.post('/source/preview',{}, {'x-test-user':'1'})
            self.assertEqual(response.status_code,200);self.assertEqual(response.json()['member_count'],3)
            self.assertTrue(response.json()['valid']);self.assertFalse(response.json()['direct_enabled'])
            self.assertEqual(self.post('/source/preview',{}, {'x-test-user':'3'}).status_code,403)
            self.assertFalse(self.client.get(PREFIX+'/link/status',headers={'x-test-user':'3'}).json()['available'])
        self.assertEqual(self.db.personnel.read(),before)
    def test_disabled_activation_cannot_create_links_or_block_revocation(self):
        self.link(3,91)
        with patch.dict(os.environ,{'STAFF_TELEGRAM_BRIDGE_ENABLED':'false'}):
            status=self.client.get(PREFIX+'/link/status',headers={'x-test-user':'3'}).json()
            self.assertTrue(status['linked']);self.assertFalse(status['available'])
            self.assertEqual(self.post('/resolve',{'telegram_id':91}).status_code,503)
            self.assertEqual(self.post('/link/start',{}, {'x-test-user':'3'}).status_code,503)
            self.assertEqual(self.post('/link/revoke',{}, {'x-test-user':'3'}).status_code,200)
        self.assertIsNone(self.db.link_for_telegram(91))
    def test_project_all_authorized_servers_no_cross_server_escalation(self):
        self.link(2,92);self.link(4,93)
        r=self.post('/read',{'telegram_id':92,'sections':['members','telegram_links','events']})
        self.assertEqual(r.status_code,200,r.text);data=r.json()
        self.assertEqual({p['server'] for p in data['members']},{'HiTech'})
        self.assertIn('staff:manage',data['permissions_by_server']['HiTech'])
        self.assertNotIn('staff:manage',data['permissions_by_server']['HiTech-Mobile'])
        self.assertNotIn('HiTech-Mobile:mobile',data['telegram_links'])
        r=self.post('/system/read',{})
        self.assertEqual(r.status_code,200,r.text);self.assertEqual(r.json()['admin_scopes']['92'],['HiTech']);self.assertIn('attendance_day',r.json()['automation_start']['HiTech:manager']);self.assertTrue(r.json()['automation_enabled'])
        self.assertEqual(self.post('/change',{'telegram_id':92,'server_id':'hitech-mobile','revision':data['revision'],'idempotency_key':'cross','op':'action','value':{'kind':'warn','member_id':'HiTech-Mobile:mobile','reason':'bad'}}).status_code,403)
    def test_bounded_hourly_log_fixture(self):
        import tracemalloc
        t=1_800_000_000;fixture=sample()
        fixture['logs']+= [[i,'2026-10-02','Example','История',f'История {i}','Manager'] for i in range(2,5002)]
        tracemalloc.start()
        try:
            token,_=self.db.tick_lease(t);people,entries=source.parse_snapshot(fixture)
            self.db.apply_source(token,people,entries,t)
            del people,entries
            token,_=self.db.tick_lease(t+3600);people,entries=source.parse_snapshot(fixture)
            result=self.db.apply_source(token,people,entries,t+3600)
            peak=tracemalloc.get_traced_memory()[1]
        finally:tracemalloc.stop()
        self.assertEqual(result['new_logs'],0)
        self.assertLess(peak,30*1024**2)
        print(f'Hourly 5001-log fixture Python traced peak {peak/1024**2:.2f} MiB')
    def test_immunity_and_resign_are_manual_scoped_and_atomic(self):
        self.link(3,91);self.link(2,92)
        def submit(kind,index,details=None):
            p={'member_id':'HiTech:example','kind':kind,'description':'Test'}
            if details:p['details']=details
            r=self.post('/change',{'telegram_id':91,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'idempotency_key':'req:'+str(index),'op':'request','value':p})
            self.assertEqual(r.status_code,200,r.text);return r.json()['result_id']
        rid=submit('problem',1,{'incident_date':datetime.now(timezone.utc).date().isoformat()})
        base={'telegram_id':92,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'idempotency_key':'review:1','op':'review','value':{'id':rid,'status':'approved','reason':'Manual'}}
        self.assertEqual(self.post('/change',base).status_code,422)
        base['value']['immunity_days']=7
        r=self.post('/change',base);self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(self.db.personnel.read()['requests'][rid]['protection']['decision'],'approved')
        resign=submit('resign',2)
        r=self.post('/change',{'telegram_id':92,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'idempotency_key':'review:2','op':'review','value':{'id':resign,'status':'approved','reason':'Agreed'}})
        self.assertEqual(r.status_code,200,r.text)
        self.assertFalse(self.db.personnel.read()['members']['HiTech:example']['active'])
    def test_root_adjust_exact_fields_and_no_identity_change(self):
        self.link(1,90);self.link(2,92)
        rev=self.db.personnel.read()['revision'];before=self.db.personnel.read()['members']['HiTech:example']
        data={'telegram_id':92,'server_id':'hitech','revision':rev,'idempotency_key':'adjust:1','op':'member_adjust',
              'value':{'member_id':'HiTech:example','fields':{'role':'Админ','oral':1},'reason':'Root approved'}}
        self.assertEqual(self.post('/change',data).status_code,403)
        data['telegram_id']=90
        self.assertEqual(self.post('/change',{**data,'value':{**data['value'],'fields':{'email':'wrong'}}}).status_code,422)
        r=self.post('/change',data);self.assertEqual(r.status_code,200,r.text)
        after=self.db.personnel.read()['members']['HiTech:example']
        self.assertEqual((after['role'],after['oral'],after['balance']),('Админ',1,0))
        for key in ('email','manager','source_role'):self.assertEqual(after[key],before[key])
        self.assertTrue(self.post('/change',data).json()['duplicate'])
    def test_secure_staging_can_run_bridge_disabled_and_import_pending_only_after_root_review(self):
        raw={'telegram_id':91,'nick':'Example','server':'HiTech','approved_by':100,'approval_ref':'join:123',
             'history':{'pending_problem':True,'pending_requests':[
                {'legacy_report_id':77,'kind':'problem','created':'2026-12-26T10:00:00Z','description':'Legacy issue','details':{'incident_date':'2026-12-26'}},
                {'legacy_report_id':78,'kind':'purchase','created':'2026-12-26T10:00:00Z','description':'Old arbitrary purchase','details':{}}
             ]}}
        body={'batch_key':'legacy-test-batch:1','links':[raw]}
        before=self.db.personnel.read()
        with patch.dict(os.environ,{'STAFF_TELEGRAM_BRIDGE_ENABLED':'false','STAFF_TELEGRAM_MIGRATION_ENABLED':'true'}):
            noauth=self.post('/migration/stage',body,{'X-Staff-Bot-Secret':'wrong'})
            self.assertEqual(noauth.status_code,401)
            stage=self.post('/migration/stage',body);self.assertEqual(stage.status_code,200,stage.text)
            self.assertEqual(stage.json()['candidates'],1);self.assertNotIn('Example',stage.text);self.assertNotIn('Legacy issue',stage.text)
            self.assertTrue(self.post('/migration/stage',body).json()['duplicate'])
            self.assertEqual(self.post('/migration/stage',{**body,'links':[{**raw,'nick':'Different'}]}).status_code,409)
            self.assertEqual(self.client.get(PREFIX+'/migration/staged',headers={'x-test-user':'3'}).status_code,403)
            listings=self.client.get(PREFIX+'/migration/staged',headers={'x-test-user':'1'}).json();self.assertEqual(listings['batches'][0]['candidates'],1)
            pp={'batch_key':body['batch_key']}
            preview=self.post('/migration/staged/preview',pp,{'x-test-user':'1'}).json()
            self.assertEqual(preview['ready'],1);self.assertEqual(preview['rows'][0]['blocked_purchase_requests'],1)
            self.assertEqual(self.db.personnel.read(),before)
            self.assertEqual(self.post('/migration/staged/apply',{**pp,'preview_hash':preview['preview_hash']},{'x-test-user':'1'}).status_code,403)
            result=self.post('/migration/staged/apply',{**pp,'preview_hash':preview['preview_hash'],'confirm':True},{'x-test-user':'1'})
            self.assertEqual(result.status_code,200,result.text);self.assertEqual(result.json()['imported_requests'],1)
            self.assertEqual(result.json()['blocked_purchase_requests'],1)
        s=self.db.personnel.read();self.assertEqual(len(s['requests']),1)
        self.assertEqual(s['members']['HiTech:example']['balance'],before['members']['HiTech:example']['balance'])
        r=next(iter(s['requests'].values()));self.assertEqual(r['legacy_report_id'],77);self.assertEqual(r['kind'],'problem');self.assertEqual(r['status'],'pending')
        # Pending protection is now represented by the imported site request,
        # not a stale permanent legacy freeze.
        with self.db.reader() as c:
            from app.staff.telegram_bridge import meta
            self.assertEqual(meta(c,'pending_problem:HiTech:example'),'0')
    def test_pending_request_notice_is_scoped_to_reviewers_and_cancels_when_resolved(self):
        self.link(3,91);self.link(2,92);self.link(4,93)
        p={'telegram_id':91,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'op':'request','idempotency_key':'req:notify',
           'value':{'member_id':'HiTech:example','kind':'weekly','description':'Test pending'}}
        result=self.post('/change',p);self.assertEqual(result.status_code,200,result.text);rid=result.json()['result_id']
        with patch.object(source,'read_direct_snapshot',side_effect=source.SourceError('mock offline')):
            self.assertEqual(self.post('/tick').json()['notifications_enqueued'],1)
        n=self.post('/notifications/pull',{}).json()['notifications'][0]
        self.assertEqual(n['telegram_id'],92);self.assertEqual(n['payload']['request_id'],rid)
        self.assertNotIn('description of private member',n['payload']['description'])
        self.assertTrue(self.post('/notifications/ack',{'id':n['id'],'lease_token':n['lease_token']}).json()['ok'])
        p.update(revision=self.db.personnel.read()['revision'],idempotency_key='req:notify:2')
        result=self.post('/change',p);rid=result.json()['result_id']
        with patch.object(source,'read_direct_snapshot',side_effect=source.SourceError('mock offline')):
            self.assertEqual(self.post('/tick').json()['notifications_enqueued'],1)
        reviewed=self.post('/change',{'telegram_id':92,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'op':'review','idempotency_key':'review:notify',
                    'value':{'id':rid,'status':'approved','reason':'Manual'}})
        self.assertEqual(reviewed.status_code,200,reviewed.text)
        self.assertEqual(self.post('/notifications/pull',{}).json()['notifications'],[])
    def test_discipline_oral_exact_week_and_cooldown(self):
        now=int(datetime(2026,12,28,10,tzinfo=timezone.utc).timestamp())
        code=self.db.start_link(3,False,now-30*86400)['code'];link=self.db.consume_code(91,code,3,now-30*86400)
        s=self.db.personnel.read();self.db.personnel.change(s['revision'],lambda s:s['members']['HiTech:example'].update(oral=2))
        def online(nick,server,first,last):
            a=date_parse(first);b=date_parse(last)
            return [{'day':(a+timedelta(days=i)).isoformat(),'ms':3*3600000} for i in range((b-a).days+1)]
        p={'member_id':'HiTech:example','server_id':'hitech','job_kind':'discipline_oral','period_start':'2026-12-21','period_end':'2026-12-27','position_started':'2026-12-01'}
        r=system_job(self.db,p,link,now=now,online=online);self.assertEqual(r['unoral'],1,r)
        self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['oral'],1)
        self.assertTrue(system_job(self.db,p,link,now=now,online=online)['duplicate'])
        p.update(period_start='2026-12-28',period_end='2027-01-03')
        r=system_job(self.db,p,link,now=now+7*86400,online=online);self.assertEqual(r['unoral'],0,r)
        self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['oral'],1)
    def test_manual_discipline_review_recomputes_full_week_and_is_atomic(self):
        from app.staff.telegram_jobs import prepare_discipline_review
        now=int(datetime(2026,12,28,10,tzinfo=timezone.utc).timestamp())
        code=self.db.start_link(2,False,now-30*86400)['code'];link=self.db.consume_code(92,code,2,now-30*86400)
        s=self.db.personnel.read();self.db.personnel.change(s['revision'],lambda s:s['members']['HiTech:example'].update(warnings=1))
        def online(nick,server,first,last):
            a=date_parse(first);b=date_parse(last)
            return [{'day':(a+timedelta(days=i)).isoformat(),'ms':5*3600000} for i in range((b-a).days+1)]
        p={'telegram_id':92,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'job_kind':'discipline_review',
           'period_start':'2026-12-21','period_end':'2026-12-27','idempotency_key':'discipline:manual:1','op':'action',
           'value':{'member_id':'HiTech:example','kind':'unwarn','amount':1,'reason':'Manual review'}}
        evidence=prepare_discipline_review(self.db,MGR,'HiTech',p,now=now,online=online)
        r=self.db.mutate(92,MGR,'HiTech',p,now=now,discipline_evidence=evidence)
        self.assertFalse(r['duplicate']);self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['warnings'],0)
        self.assertTrue(self.db.mutate(92,MGR,'HiTech',p,now=now,discipline_evidence=evidence)['duplicate'])
    def test_owner_confirmed_migration_never_mutates_staff_balance(self):
        raw={'telegram_id':91,'nick':'Example','server':'HiTech','approved_by':100,'approval_ref':'join:123',
             'history':{'payroll':[{'week_start':'2026-12-21'}]}}
        p={'links':[raw]}
        before=self.db.personnel.read();preview=preview_migration(self.db,self.auth,CLAIMS,p);self.assertEqual(preview['ready'],1,preview)
        with self.assertRaises(domain.Denied):apply_migration(self.db,self.auth,CLAIMS,{**p,'preview_hash':preview['preview_hash']})
        result=apply_migration(self.db,self.auth,CLAIMS,{**p,'confirm':True,'preview_hash':preview['preview_hash']})
        self.assertEqual(result['linked'],1);self.assertEqual(self.db.link_for_telegram(91)['user_id'],3);self.assertEqual(self.db.personnel.read(),before)
        invalid=preview_migration(self.db,self.auth,CLAIMS,{'links':[{**raw,'nick':'Invented','telegram_id':92}]})
        self.assertEqual(invalid['blocked'],1)
def date_parse(v):
    from datetime import date
    return date.fromisoformat(v)
if __name__=='__main__':unittest.main()
