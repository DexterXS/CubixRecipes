import tempfile,unittest
from pathlib import Path
from app.staff import source,store,writer

ROOT={'email':'owner@example.test','is_root_admin':True}
OTHER={'email':'outsider@example.test','is_root_admin':False}
MGR={'email':'manager@example.test','is_root_admin':False}
MEMBER={'email':'member@example.test','is_root_admin':False}
HEADER=list(source.SHEET_HEADERS)

def sample():
    return {'roster':[['HiTech-Multi #1'],HEADER,[0,'Админ','Manager','-','','=1','-','∞','∞',''],[7,'Хелпер','Example',46000,'','=1','2 устника',0,0,''],['HiTech Mobile #1'],HEADER,[3,'Модератор','Mobile',46000,'','=1','-',0,0,'']], 'logs':[[],[],[],[],list(source.LOG_HEADERS),[],[],[],[1,46001,'Example','Другие ситуации','Test','Manager']]}
def synced():
    s=store.default();d=sample();store.apply_sync(s,d,ROOT,store.digest(d));return s

class StaffTests(unittest.TestCase):
    def test_import_headers_and_errors(self):
        p,e=source.parse_snapshot(sample());self.assertEqual(len(p),3);self.assertEqual(len(e),1);self.assertEqual(next(iter(e.values()))['member_id'],'HiTech:example');self.assertTrue(next(iter(e.values()))['day'])
        d=sample();d['roster'].append(d['roster'][-1]);self.assertRaises(source.SourceError,source.parse_snapshot,d)
    def test_default_no_write(self):
        s=store.default();self.assertEqual(s['settings']['mode'],'sheet_to_site');self.assertFalse(any(s['settings']['write'].values()));self.assertRaises(source.SourceError,writer.plan,s,sample())
    def test_actions_and_reconciliation(self):
        s=synced();p=s['members']['HiTech:example'];store.action(s,ROOT,{'member_id':p['id'],'kind':'oral','reason':'test'});self.assertEqual((p['warnings'],p['oral']),(1,0));self.assertEqual(p['balance'],7)
        preview=store.sync_preview(s,sample());self.assertTrue(preview['changes']);store.apply_sync(s,sample(),ROOT,preview['hash']);self.assertEqual(s['members'][p['id']]['oral'],2);self.assertTrue(any(x['kind']=='Устник' for x in s['events'].values()))
    def test_role_separation(self):
        s=synced();store.bind(s,ROOT,{'member_id':'HiTech:manager','email':MGR['email'],'manager':True});store.bind(s,ROOT,{'member_id':'HiTech:example','email':MEMBER['email'],'manager':False});self.assertEqual(store.view(s,OTHER)['members'],[]);self.assertEqual(len(store.view(s,MEMBER)['members']),1);self.assertEqual(len(store.view(s,MGR)['members']),2);self.assertRaises(store.Denied,store.action,s,MGR,{'member_id':'HiTech-Mobile:mobile','kind':'warn','reason':'test'});self.assertRaises(store.Denied,store.action,s,MGR,{'member_id':'HiTech:manager','kind':'warn','reason':'test'});self.assertRaises(store.Denied,store.bind,s,MEMBER,{'member_id':'HiTech:example','email':OTHER['email']})
    def test_write_guard(self):
        s=synced();rights=dict.fromkeys(store.WRITE_FIELDS,False);rights['discipline']=True;self.assertRaises(ValueError,store.configure,s,ROOT,{'mode':'site_to_sheet','write':rights},False);store.configure(s,ROOT,{'mode':'site_to_sheet','write':rights},True);store.action(s,ROOT,{'member_id':'HiTech:example','kind':'warn','reason':'test'});p=writer.plan(s,sample());self.assertEqual(len(p['changes']),1);self.assertEqual(p['changes'][0]['range'],"'Состав'!H4");self.assertRaises(source.SourceError,writer.write,s,sample(),p['hash'])
    def test_conflict_storage(self):
        with tempfile.TemporaryDirectory() as d:
            db=store.Store(Path(d)/'staff.sqlite3');db.change(0,lambda s:store.apply_sync(s,sample(),ROOT,store.digest(sample())));self.assertRaises(store.Conflict,db.change,0,lambda s:None);self.assertEqual(db.read()['revision'],1);self.assertEqual(len(db.read()['members']),3)
    def test_log_corrections_audit(self):
        s=synced();eid=next(k for k in s['events'] if k.startswith('sheet:'));store.edit_log(s,ROOT,{'event_id':eid,'description':'corrected','reason':'typo'});self.assertEqual(s['events'][eid]['description'],'corrected');self.assertEqual(s['audit'][-1]['before']['description'],'Test')
    def test_snapshot_stale(self):
        s=synced();self.assertRaises(store.Conflict,store.apply_sync,s,sample(),ROOT, 'wrong')

    def test_api_security(self):
        from fastapi import FastAPI,Request
        from fastapi.testclient import TestClient
        from types import SimpleNamespace
        from app.api.staff import router
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'servers'/'pc';path.mkdir(parents=True)
            db=store.Store(Path(d)/'personnel.sqlite3');db.change(0,lambda s:store.apply_sync(s,sample(),ROOT,store.digest(sample())))
            app=FastAPI()
            @app.middleware('http')
            async def auth(request:Request,call_next):
                request.state.server_context=SimpleNamespace(admin_data_dir=path)
                user=request.headers.get('x-test-user')
                request.state.auth_user=ROOT if user=='root' else OTHER if user=='other' else None
                return await call_next(request)
            app.include_router(router);c=TestClient(app)
            self.assertEqual(c.get('/api/personnel').status_code,401)
            self.assertEqual(c.get('/api/personnel',headers={'x-test-user':'other'}).json()['members'],[])
            self.assertEqual(c.get('/api/personnel/sync/preview',headers={'x-test-user':'other'}).status_code,403)
            self.assertEqual(c.post('/api/personnel/change',headers={'x-test-user':'other'},json={'revision':1,'op':'action','value':{'member_id':'HiTech:example','kind':'warn','reason':'test'}}).status_code,403)
            self.assertEqual({p['server'] for p in c.get('/api/personnel',headers={'x-test-user':'root'}).json()['members']},{'HiTech','HiTech-Mobile'})

    def test_purchase_approval_once(self):
        s=synced();store.bind(s,ROOT,{'member_id':'HiTech:example','email':MEMBER['email'],'manager':False});store.item(s,ROOT,{'name':'Sample item','reference':'example:item','price':2,'active':True});item=next(iter(s['items']));store.add_request(s,MEMBER,{'member_id':'HiTech:example','kind':'purchase','description':'Request','item_id':item,'quantity':2});rid=next(iter(s['requests']));store.review_request(s,ROOT,{'id':rid,'status':'approved','reason':'OK'});self.assertEqual(s['members']['HiTech:example']['balance'],3);self.assertRaises(ValueError,store.review_request,s,ROOT,{'id':rid,'status':'approved','reason':'Again'})
