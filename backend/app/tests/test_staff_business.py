"""Integration/fixture tests for site-owned personnel business logic."""
from datetime import datetime, date, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch
import os,json
from app.api.staff_telegram import PREFIX,SERVICE_PATHS
from app.staff import business,source,store as domain
from app.staff.telegram_bridge import state_read,state_write,setmeta,meta
from app.tests.test_staff_telegram import Tests,HEAD,ROOT,MGR,MEMBER

MONDAY=int(datetime(2026,12,28,10,tzinfo=timezone.utc).timestamp())
SUNDAY=date(2026,12,27)
PREVIOUS=date(2026,12,21)
def online(nick,server,first,last):
    a=date.fromisoformat(first);b=date.fromisoformat(last)
    ms=3*3_600_000
    return [{'day':str(a+timedelta(days=i)),'ms':ms} for i in range((b-a).days+1)]

class BusinessTests(TestCase):
    def setUp(self):
        Tests.setUp(self)
        secret=patch.dict(os.environ,{'STAFF_ARCHIVE_ENCRYPTION_SECRET':'fixture-business-archive'})
        secret.start();self.addCleanup(secret.stop)
    def archive_proof(self):
        from app.staff.telegram_archive import ArchiveStore
        import hashlib
        archive=ArchiveStore(self.directory/'staff_telegram_history.sqlite3')
        m={'version':1,'source_sha256':'1'*64,'tables':{'empty':{'columns':['id'],'count':0,'sha256':hashlib.sha256(b'').hexdigest()}}}
        status=archive.begin({'archive_id':'fixture-accepted','manifest':m})
        archive.seal('fixture-accepted');archive.accept('fixture-accepted',status['manifest_sha256'],1,True)
        return {'archive_id':'fixture-accepted','manifest_sha256':status['manifest_sha256'],'source_sha256':m['source_sha256']}
    post=Tests.post
    link=Tests.link
    def old_links(self):
        for uid,tid in ((3,91),(2,92),(4,93)):
            code=self.db.start_link(uid,True,MONDAY-40*86400)['code']
            self.db.consume_code(tid,code,uid,MONDAY-40*86400)
    def env_flags(self,**flags):
        return patch.dict(os.environ,flags)
    def read(self,tg,server,section,**payload):
        return self.post('/business/read',{'telegram_id':tg,'server_id':server,'section':section,**payload})
    def test_right_aligned_0_1_2_3_4_dedup_and_daily_floor(self):
        base=self.db.personnel.read()
        # Construct complete fixture states, with a cross-server manager alias,
        # duplicate nick on two servers, and qualifying participants by count.
        with self.db.transaction() as c:
            s=state_read(c);s['members']={}
            def person(nick,server,role='Хелпер'):
                return {'id':server+':'+nick.casefold(),'nick':nick,'server':server,'role':role,'active':True}
            for p in (person('AdminAlias','HiTech','Админ'),person('AdminAlias','HiTech-Mobile'),person('Same','HiTech'),person('Same','HiTech-Mobile'),
                      *[person(f'P{i}','HiTech-Mobile') for i in range(1,5)]):s['members'][p['id']]=p
            state_write(c,s)
        for count in range(5):
            def totals(nick,server,first,last,count=count):
                # Same total on both servers except case: keep one best.
                eligible=nick=='Same' and count>=1 or nick.startswith('P') and int(nick[1:])<count
                val=2*3_600_000+37*60_000+59_999 if eligible else 0
                # 8 * 157 = 1256 minutes, just below the threshold despite
                # fractional total exceeding 1260.
                if eligible:val+=60_000
                return [{'day':str(date.fromisoformat(first)+timedelta(days=i)),'ms':val} for i in range(8)]
            res=business.weekly_top(self.db,SUNDAY,now=MONDAY,online=totals)
            n=min(count,3);self.assertEqual(len(res['winners']),n)
            self.assertEqual([x['rank'] for x in res['winners']],list(range(4-n,4)))
            self.assertEqual([x['prize'] for x in res['winners']],list(business.TOP_PRIZES[3-n:]))
            self.assertTrue(all(x['nick']!='AdminAlias' for x in res['winners']))
            self.assertTrue(all(x['minutes']==1264 for x in res['winners']))
        # Flooring per day, not the aggregate fraction.
        def fractional(nick,server,first,last):
            return [{'day':str(date.fromisoformat(first)+timedelta(days=i)),'ms':157*60000+59999} for i in range(8)]
        self.assertEqual(business.weekly_top(self.db,SUNDAY,now=MONDAY,online=fractional)['winners'],[])
        # API failure is all-or-nothing, no frozen partial list.
        with self.assertRaises(source.SourceError):
            business.weekly_top(self.db,SUNDAY,save=True,now=MONDAY,online=lambda *a:[])
        with self.db.reader() as c:self.assertIsNone(c.execute('SELECT * FROM staff_business_top').fetchone())
        with self.db.transaction() as c:state_write(c,base)
    def test_entrypoint_top_scope_and_readonly_snapshot(self):
        self.old_links();before=self.db.personnel.read()
        with patch.object(source,'online',side_effect=online),patch('app.api.staff_telegram.now_ts',return_value=MONDAY):
            # Two global qualifying workers, PC manager sees only PC rank.
            root=self.post('/business/history',{'section':'weekly_top','end':str(SUNDAY)},{'x-test-user':'1','X-Server-Id':'hitech'})
            self.assertEqual(root.status_code,200,root.text);full=root.json()
            self.assertEqual([(r['rank'],r['prize']) for r in full['winners']],[(2,150),(3,100)])
            self.assertFalse(full['saved']);self.assertEqual(full['issuance'],'manual_list_only')
            scoped=self.read(92,'hitech','weekly_top',end=str(SUNDAY)).json()
            self.assertEqual([(r['rank'],r['prize']) for r in scoped['winners']],[(2,150)])
            self.assertTrue(scoped['scoped'])
            self.assertEqual(self.read(93,'hitech-mobile','weekly_top',end=str(SUNDAY)).json()['winners'][0]['rank'],3)
            self.assertEqual(self.read(91,'hitech','weekly_top',end='2028-01-01').status_code,422)
            self.assertEqual(self.post('/business/read',{'telegram_id':91,'server_id':'hitech','section':'weekly_top'},{'X-Staff-Bot-Secret':'invalid'}).status_code,401)
            self.assertEqual(self.post('/business/history',{'section':'weekly_top'},HEAD).status_code,401)
        self.assertEqual(self.db.personnel.read(),before)
        frozen=business.weekly_top(self.db,SUNDAY,save=True,now=MONDAY,online=online)
        self.assertTrue(frozen['saved'])
        again=business.weekly_top(self.db,SUNDAY,now=MONDAY+3600,online=lambda *a:(_ for _ in ()).throw(AssertionError('snapshot')))
        self.assertEqual(again,frozen)
    def test_bootstrap_partial_gate_cutoffs_and_manual_salary(self):
        self.old_links()
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='false',STAFF_BUSINESS_BOOTSTRAP_ENABLED='true',STAFF_TELEGRAM_AUTOMATION_ENABLED='true'),patch('app.api.staff_telegram.now_ts',return_value=MONDAY),patch.object(source,'online',side_effect=online),patch.object(business,'now_ts',return_value=MONDAY):
            before=self.db.personnel.read()
            self.assertEqual(self.post('/business/tick').json()['status'],'disabled')
            partial=self.post('/business/bootstrap',{'notifications':[],'salary_edits':[],'discipline_pending':[]})
            self.assertEqual(partial.status_code,200,partial.text);self.assertFalse(partial.json()['complete'])
            with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='true',STAFF_BUSINESS_BOOTSTRAP_ENABLED='false'):
                self.assertEqual(self.post('/business/tick').json()['status'],'bootstrap_required')
            self.assertEqual(self.post('/business/tick').json()['status'],'disabled')
            self.assertEqual(self.post('/business/bootstrap',{'final':True}).status_code,409)
            proof=self.archive_proof()
            self.assertEqual(self.post('/business/bootstrap',{'final':True,**proof,'source_sha256':'0'*64}).status_code,409)
            final=self.post('/business/bootstrap',{**proof,'notifications':[],'salary_edits':[{'member_id':'HiTech:example','week_start':str(PREVIOUS),'amount_dc':123,'edit_reason':'Fixture edit'}],'discipline_pending':[],'final':True})
            self.assertEqual(final.status_code,200,final.text);self.assertTrue(final.json()['complete'])
            self.assertEqual(final.json()['salary_edits_imported'],1)
            self.assertEqual(self.db.personnel.read(),before)
            os.environ['STAFF_BUSINESS_AUTHORITY_ENABLED']='true'
            self.assertEqual(self.post('/business/tick').json()['status'],'bootstrap_open')
            os.environ['STAFF_BUSINESS_BOOTSTRAP_ENABLED']='false'
            list_result=self.read(92,'hitech','salary_tasks')
            self.assertEqual(list_result.status_code,200,list_result.text)
            task=list_result.json()['rows'][0]
            self.assertEqual(task['amount_dc'],123);self.assertEqual(task['edit_reason'],'Fixture edit')
            detailed=self.read(92,'hitech','salary_tasks',task_id=task['id'])
            self.assertEqual(detailed.status_code,200,detailed.text);t=detailed.json()['rows'][0]
            self.assertEqual((t['suggested_dc'],t['amount_dc']),(210,123))
            self.assertEqual(self.read(91,'hitech','salary_tasks').status_code,403)
            self.assertEqual(self.read(92,'hitech-mobile','salary_tasks').status_code,403)
            # Old job authority denied when new site scheduler gate on.
            old=self.post('/system/change',{'member_id':'HiTech:example','server_id':'hitech','job_kind':'salary','period_start':str(PREVIOUS),'period_end':str(SUNDAY)})
            self.assertEqual(old.status_code,403)
            tick=self.post('/business/tick')
            self.assertEqual(tick.status_code,200,tick.text);self.assertEqual(tick.json()['status'],'complete')
            self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['balance'],before['members']['HiTech:example']['balance'])
            self.assertEqual(self.post('/business/tick').json()['status'],'not_due')
            approve={'telegram_id':92,'server_id':'hitech','op':'salary_approve','task_id':t['id'],'version':t['version']}
            one=self.post('/business/change',approve)
            self.assertEqual(one.status_code,200,one.text);self.assertEqual(one.json()['task']['status'],'approved')
            self.assertEqual(self.post('/business/change',approve).json()['duplicate'],True)
            self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['balance'],before['members']['HiTech:example']['balance']+123)
            with self.env_flags(STAFF_BUSINESS_BOOTSTRAP_ENABLED='false'):
                self.assertEqual(self.post('/business/bootstrap',{'final':True}).status_code,403)
    def test_no_retroactive_new_link_and_notice_permissions(self):
        # Link today. The existing first_allowed cutoff is tomorrow.
        self.link(3,91);self.link(2,92);self.link(4,93)
        now=int(datetime.now(timezone.utc).timestamp())
        before=self.db.personnel.read()
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='false',STAFF_BUSINESS_BOOTSTRAP_ENABLED='true',STAFF_TELEGRAM_AUTOMATION_ENABLED='true'),patch('app.api.staff_telegram.now_ts',return_value=now),patch.object(business,'now_ts',return_value=now),patch.object(source,'online',side_effect=online):
            self.assertTrue(self.post('/business/bootstrap',{'final':True,**self.archive_proof()}).json()['complete'])
            os.environ['STAFF_BUSINESS_AUTHORITY_ENABLED']='true';os.environ['STAFF_BUSINESS_BOOTSTRAP_ENABLED']='false'
            tick=self.post('/business/tick')
            self.assertEqual(tick.status_code,200,tick.text)
            self.assertEqual(tick.json()['jobs'],0)
            self.assertEqual(self.db.personnel.read(),before)
            with self.db.reader() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM staff_tg_jobs').fetchone()[0],0)
            # Own online calculations and exact scope.
            summary=self.read(91,'hitech','online_summary',member_id='HiTech:example').json()
            self.assertEqual(summary['total_ms'],8*3*3600000);self.assertEqual(summary['active_days'],8)
            self.assertEqual(summary['average_active_ms'],3*3600000)
            self.assertEqual(self.read(93,'hitech-mobile','online_summary',member_id='HiTech:example').status_code,403)
            self.assertEqual(self.read(91,'hitech','promotion',member_id='HiTech:example').json()['salary_eligible'],True)
    def test_promotion_request_and_purchase_authority(self):
        self.old_links()
        with self.db.transaction() as c:setmeta(c,'business_bootstrap_done','1')
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='true'),patch('app.api.staff_telegram.now_ts',return_value=MONDAY):
            promotion=self.read(91,'hitech','promotion',member_id='HiTech:example').json()
            self.assertTrue(promotion['can_request'])
            options=self.read(91,'hitech','request_options',member_id='HiTech:example').json()['kinds']
            self.assertNotIn('shop',options);self.assertNotIn('extra',options)
            payload={'telegram_id':91,'server_id':'hitech','op':'promotion_request','member_id':'HiTech:example','idempotency_key':'promotion:fixture'}
            self.assertEqual(self.post('/business/change',payload).status_code,200)
            self.assertTrue(self.post('/business/change',payload).json()['duplicate'])
            self.assertFalse(self.read(91,'hitech','promotion',member_id='HiTech:example').json()['can_request'])
            self.assertEqual(self.post('/business/change',{**payload,'idempotency_key':'promotion:second'}).status_code,403)
            with self.db.transaction() as c:
                s=state_read(c);s['items']['fixture']={'name':'Fixture item','price':1.5,'kind':'nei','active':True,'server_id':'hitech'}
                state_write(c,s)
            q=self.read(91,'hitech','purchase_quote',member_id='HiTech:example',item_id='fixture',quantity=2).json()
            self.assertTrue(q['can_submit']);self.assertEqual(q['total_dc'],3)
            self.assertFalse(self.read(91,'hitech','purchase_quote',member_id='HiTech:example',item_id='fixture',quantity=1).json()['can_submit'])
    def test_notice_dedup_quiet_scope_and_report_completion(self):
        self.old_links()
        sun=datetime(2026,12,27,17,30,tzinfo=timezone.utc) # 18:30 Berlin
        now=int(sun.timestamp());s=self.db.personnel.read()
        links={mid:self.db.link_for_telegram(tg) for mid,tg in (('HiTech:example',91),('HiTech:manager',92),('HiTech-Mobile:mobile',93))}
        admins={'HiTech':[{**links['HiTech:manager'],'business_rights':MGR['permissions']}],'HiTech-Mobile':[]}
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='false',STAFF_BUSINESS_BOOTSTRAP_ENABLED='true'):
            data={'notifications':[{'event_key':'weekly:2026-12-27:first:91:HiTech','recipient':91},
                                   {'event_key':'weekly_top:2026-12-27','recipient':92}],'final':True}
            self.assertEqual(business.bootstrap(self.db,s,links,admins,data,now)['notifications_imported'],2)
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='true',STAFF_BUSINESS_BOOTSTRAP_ENABLED='false'):
            self.assertGreaterEqual(business.notification_intents(self.db,s,links,admins,now),1)
            self.assertEqual(business.notification_intents(self.db,s,links,admins,now),0)
            with self.db.reader() as c:
                rows=list(c.execute("SELECT * FROM staff_tg_outbox WHERE json_extract(payload,'$.business_type')='weekly'"))
            self.assertEqual(len(rows),1);self.assertEqual(rows[0]['telegram_id'],93)
            self.assertTrue(business.notice_valid(self.db,s,rows[0],links,admins,now))
            # New website weekly submission invalidates an unsent reminder.
            with self.db.transaction() as c:
                latest=state_read(c)
                latest['requests']['submitted']={'id':'submitted','member_id':'HiTech-Mobile:mobile','kind':'weekly','status':'pending','created':'2026-12-27T15:00:00+00:00'}
                state_write(c,latest)
            self.assertFalse(business.notice_valid(self.db,self.db.personnel.read(),rows[0],links,admins,now))
            top=business.weekly_top(self.db,SUNDAY,save=True,now=MONDAY,online=online)
            business.notification_intents(self.db,s,links,admins,MONDAY,top)
            with self.db.reader() as c:self.assertEqual(c.execute("SELECT COUNT(*) FROM staff_tg_outbox WHERE json_extract(payload,'$.business_type')='top'").fetchone()[0],0)
    def test_pending_discipline_and_attendance_migrate_review_once(self):
        self.old_links()
        with self.db.transaction() as c:
            s=state_read(c);s['members']['HiTech:example']['warnings']=1;state_write(c,s)
        def five(nick,server,first,last):
            return [dict(r,ms=5*3600000) for r in online(nick,server,first,last)]
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='false',STAFF_BUSINESS_BOOTSTRAP_ENABLED='true'),patch('app.api.staff_telegram.now_ts',return_value=MONDAY),patch.object(source,'online',side_effect=five):
            boot=self.post('/business/bootstrap',{**self.archive_proof(),'discipline_pending':[{'member_id':'HiTech:example','week_start':str(PREVIOUS),'legacy_task_id':42}],
                   'attendance_pending':[{'member_id':'HiTech:example','first':'2026-12-12','last':'2026-12-14'}],'final':True})
            self.assertEqual(boot.status_code,200,boot.text);self.assertEqual(boot.json()['attendance_imported'],1)
            self.assertEqual(boot.json()['discipline_imported'],1)
            os.environ['STAFF_BUSINESS_AUTHORITY_ENABLED']='true';os.environ['STAFF_BUSINESS_BOOTSTRAP_ENABLED']='false'
            d=self.read(92,'hitech','discipline_tasks').json()['rows'][0]
            detail=self.read(92,'hitech','discipline_tasks',task_id=d['id']).json()['rows'][0]
            self.assertTrue(detail['can_accept']);self.assertEqual(len(detail['days']),7)
            cmd={'telegram_id':92,'server_id':'hitech','op':'discipline_accept','task_id':d['id'],'version':d['version']}
            one=self.post('/business/change',cmd);self.assertEqual(one.status_code,200,one.text)
            self.assertEqual(self.db.personnel.read()['members']['HiTech:example']['warnings'],0)
            self.assertTrue(self.post('/business/change',cmd).json()['duplicate'])
            a=self.read(92,'hitech','attendance_issues').json()['rows'][0]
            before=self.db.personnel.read()['members']['HiTech:example'].copy()
            cmd={'telegram_id':92,'server_id':'hitech','op':'attendance_close','task_id':a['id'],'version':a['version']}
            self.assertEqual(self.post('/business/change',cmd).json()['status'],'closed')
            self.assertEqual(self.db.personnel.read()['members']['HiTech:example'],before)
            self.assertEqual(self.read(92,'hitech','attendance_issues').json()['rows'],[])
    def test_site_validates_checklist_and_helper_role(self):
        self.old_links()
        with self.env_flags(STAFF_BUSINESS_AUTHORITY_ENABLED='true',STAFF_ARCHIVE_ENCRYPTION_SECRET='fixture-archive'):
            before=self.db.personnel.read()
            value={'member_id':'HiTech:example','kind':'shop','description':'Fixture shop','details':{'shop_name':'Fixture'},
                   'attachments':[{'kind':'photo','file_id':'fixture-file','caption':'proof'}],
                   'checklist':{'answers':{str(i):'ok' for i in range(7)},'notes':''}}
            def call(v,key):return self.post('/change',{'telegram_id':91,'server_id':'hitech','op':'request','value':v,'revision':self.db.personnel.read()['revision'],'idempotency_key':key})
            self.assertEqual(call(value,'shop-helper').status_code,403)
            self.assertEqual(self.db.personnel.read(),before)
            with self.db.transaction() as c:
                s=state_read(c);s['members']['HiTech:example']['role']='Мл.Модератор';state_write(c,s)
            self.assertEqual(call({k:v for k,v in value.items() if k!='checklist'},'shop-no-checklist').status_code,422)
            self.assertEqual(call({**value,'attachments':[]},'shop-no-files').status_code,422)
            self.assertEqual(call({**value,'checklist':{'answers':{str(i):'issue' for i in range(7)},'notes':''}},'shop-no-notes').status_code,422)
            result=call(value,'shop-valid');self.assertEqual(result.status_code,200,result.text)
            rid=result.json()['result_id'];self.assertEqual(self.db.personnel.read()['requests'][rid]['checklist'],value['checklist'])
            options=self.read(91,'hitech','request_options',member_id='HiTech:example').json()
            self.assertEqual(len(options['shop_steps']),7);self.assertEqual(options['attendance_limits'][-1],{'role':'Мл.Админ','days':11,'period':'month'})
