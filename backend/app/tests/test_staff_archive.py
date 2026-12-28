"""Entry-point tests: full historical archive + transfer + evidence, fixtures only."""
import base64
import hashlib
import json
import os
import sqlite3
import tempfile
from pathlib import Path
from unittest.mock import patch
from unittest import TestCase
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from app.api.staff_telegram import PREFIX,SERVICE_PATHS
from app.staff.telegram_archive import canonical,archive_cipher
from app.staff import source
# Reuse actual router/app/auth test fixture, without inheriting its test methods.
from app.tests.test_staff_telegram import Tests,HEAD,ROOT,MEMBER,sample

class ArchiveTests(TestCase):
    setUp=Tests.setUp
    post=Tests.post
    link=Tests.link
    @property
    def headers(self):return {'x-test-user':'1','X-Server-Id':'hitech'}
    def activate(self):
        env=patch.dict(os.environ,{'AUTH_SESSION_SECRET':'fixture-stable-archive-key',
            'STAFF_TELEGRAM_MIGRATION_ENABLED':'true','STAFF_SHEET_CREDENTIAL_TRANSFER_ENABLED':'true','STAFF_ARCHIVE_ENCRYPTION_SECRET':'fixture-dedicated-archive','STAFF_SHEET_ENCRYPTION_SECRET':'fixture-dedicated-sheet'})
        env.start();self.addCleanup(env.stop)
    def fixture(self):
        rows={
          'report':[{'id':1,'user':91,'nick':'Example','server':'HiTech','kind':'proof','status':'approved',
                     'files':json.dumps([{'kind':'photo','file':'fixture-file','caption':'caption'}]),'created':'2026-10-01','target_nick':'Target','rule':'2.3','description':'fixture evidence','coins':0},
                    {'id':2,'user':93,'nick':'Mobile','server':'HiTech-Mobile','kind':'proof','status':'pending',
                     'files':'[]','created':'2026-10-02','target_nick':'Target','rule':'2.30','description':'mobile only','coins':0},
                    {'id':3,'user':999,'nick':'Unverified','server':'HiTech','kind':'proof','status':'approved',
                     'files':'[]','created':'2026-10-03','target_nick':'Other','rule':'2.3','description':'unresolved','coins':0}],
          'staff_leave':[{'report_id':1,'user_id':91,'first_day':'2026-10-01','last_day':'2026-10-02'}],
          'upload':[{'user':91,'file':'pending-file','kind':'document','caption':'draft'}],
          'automation_settings':[{'name':'sensitive','value':'never-render-this-fixture-secret'}],
          'future_unknown':[{'record':7,'blob':{'$blob':base64.b64encode(b'\x00\xff').decode()},'payload':'unmapped'}],
          'sqlite_sequence':[{'name':'report','seq':3}],
          'empty':[]
        }
        m={'version':1,'source_sha256':hashlib.sha256(b'fixture source sqlite backup').hexdigest(),'tables':{},
            'user_version':9,'application_id':0,'schema_objects':[{'type':'table','name':'report','table':'report','sql':'CREATE TABLE report(id INTEGER PRIMARY KEY)'}]}
        for t,rs in rows.items():
            cols=list(rs[0]) if rs else ['id']
            m['tables'][t]={'columns':cols,'count':len(rs),'sha256':hashlib.sha256(b''.join(canonical(r)+b'\n' for r in rs)).hexdigest()}
        return rows,m
    def stage(self):
        rows,m=self.fixture()
        data={'archive_id':'test-full-v1','manifest':m}
        r=self.post('/archive/begin',data);self.assertEqual(r.status_code,200,r.text)
        self.assertEqual(r.json()['manifest_sha256'],hashlib.sha256(canonical(m)).hexdigest())
        key=data['archive_id']
        for t,rs in rows.items():
            if not rs:continue
            chunk={'archive_id':key,'table':t,'offset':0,'rows':rs}
            result=self.post('/archive/chunk',chunk)
            self.assertEqual(result.status_code,200,result.text)
            self.assertTrue(self.post('/archive/chunk',chunk).json()['duplicate'])
        return rows,m,key
    def test_archive_full_hash_reconciliation_and_exact_scopes(self):
        self.activate();self.link(3,91);self.link(4,93);self.link(2,92)
        before=self.db.personnel.read()
        rows,m,key=self.stage()
        h=hashlib.sha256(canonical(m)).hexdigest()
        self.assertEqual(self.post('/archive/accept',{'archive_id':key,'manifest_sha256':h,'confirm':True},self.headers).status_code,409)
        sealed=self.post('/archive/seal',{'archive_id':key})
        self.assertEqual(sealed.status_code,200,sealed.text);self.assertEqual(sealed.json()['attachment_refs_count'],2)
        self.assertFalse(self.post('/archive/receipt',{'archive_id':key}).json()['accepted'])
        self.assertEqual(self.post('/archive/accept',{'archive_id':key,'manifest_sha256':h,'confirm':True},{'x-test-user':'3'}).status_code,403)
        self.assertEqual(self.post('/archive/accept',{'archive_id':key,'manifest_sha256':'0'*64,'confirm':True},self.headers).status_code,409)
        self.assertEqual(self.post('/archive/accept',{'archive_id':key,'manifest_sha256':h,'confirm':True},self.headers).status_code,200)
        receipt=self.post('/archive/receipt',{'archive_id':key}).json()
        self.assertTrue(receipt['accepted']);self.assertEqual(receipt['counts'],{k:len(v) for k,v in rows.items()})
        self.assertEqual(receipt['manifest_sha256'],h);self.assertEqual(receipt['source_sha256'],m['source_sha256'])
        self.assertEqual(receipt['attachment_refs_count'],2);self.assertFalse(receipt['media_binaries_copied'])
        with patch.dict(os.environ,{'STAFF_TELEGRAM_MIGRATION_ENABLED':'false'}):
            active=self.post('/archive/receipt',{'archive_id':key})
            self.assertEqual(active.status_code,200,active.text);self.assertEqual(active.json(),receipt)
            self.assertEqual(self.post('/archive/receipt',{'archive_id':key},{'X-Staff-Bot-Secret':'invalid'}).status_code,401)
            self.assertEqual(self.post('/archive/begin',{'archive_id':key,'manifest':m}).status_code,503)
            self.assertEqual(self.post('/source/credential-preview').status_code,503)
        self.assertEqual(self.db.personnel.read(),before)
        scoped={'archive_id':key,'table':'report','server_id':'hitech','telegram_id':91}
        personal=self.post('/archive/read',scoped);self.assertEqual(personal.status_code,200,personal.text)
        self.assertEqual([x['data']['id'] for x in personal.json()['rows']],[1])
        self.assertIn('fixture-file',personal.json()['rows'][0]['data']['files'])
        manager=self.post('/archive/read',{**scoped,'telegram_id':92})
        self.assertEqual(manager.status_code,200,manager.text)
        self.assertEqual([x['data']['id'] for x in manager.json()['rows']],[1])
        mobile=self.post('/archive/read',{**scoped,'telegram_id':93,'server_id':'hitech-mobile'})
        self.assertEqual([x['data']['id'] for x in mobile.json()['rows']],[2])
        self.assertEqual(self.post('/archive/read',{**scoped,'table':'future_unknown'}).status_code,403)
        own_children=self.post('/archive/read',{**scoped,'table':'staff_leave','report_id':1})
        self.assertEqual(len(own_children.json()['rows']),1)
        browser=self.post('/archive/history',{'archive_id':key,'table':'report','order':'desc','limit':1},self.headers).json()
        self.assertEqual(browser['rows'][0]['data']['id'],3);self.assertNotIn('files',browser['rows'][0]['data'])
        second=self.post('/archive/history',{'archive_id':key,'table':'report','order':'desc','limit':1,'after':browser['next_after']},self.headers).json()
        self.assertEqual(second['rows'][0]['data']['id'],2)
        filtered=self.post('/archive/history',{'archive_id':key,'table':'report','rule':'2.3','server':'HiTech'},self.headers).json()
        self.assertEqual([x['data']['id'] for x in filtered['rows']],[1,3])
        self.assertEqual(self.post('/archive/history',{'archive_id':key,'table':'future_unknown'},self.headers).status_code,403)
        safe=self.post('/archive/history',{'archive_id':key,'table':'automation_settings'},self.headers)
        self.assertNotIn('never-render-this-fixture-secret',safe.text)
        # Verify offline reconstruction from sealed data, all columns/rows,
        # exact BLOB bytes and empty table, no untrusted SQL executed.
        archive=self.directory/'staff_telegram_history.sqlite3'
        c=sqlite3.connect(archive);decoded={}
        for table,rs in rows.items():
            decoded[table]=[json.loads(archive_cipher().decrypt(x[0].encode())) for x in c.execute('SELECT body FROM archive_rows WHERE archive_id=? AND table_name=? ORDER BY idx',(key,table))]
        self.assertEqual(decoded,rows);c.close()
        for file in self.directory.glob('staff_telegram_history.sqlite3*'):
            self.assertNotIn(b'never-render-this-fixture-secret',file.read_bytes())
        # Tampering after acceptance must prevent cleanup receipt.
        c=sqlite3.connect(archive);c.execute("UPDATE archive_rows SET row_sha256=? WHERE table_name='future_unknown'",('0'*64,));c.commit();c.close()
        self.assertEqual(self.post('/archive/receipt',{'archive_id':key}).status_code,409)
    def test_incomplete_bad_chunk_and_disabled_no_import(self):
        key='test-full-v1';rows,m=self.fixture()
        self.assertEqual(self.post('/archive/begin',{'archive_id':key,'manifest':m}).status_code,503)
        self.activate()
        self.assertEqual(self.post('/archive/begin',{'archive_id':key,'manifest':m},{'X-Staff-Bot-Secret':'invalid'}).status_code,401)
        self.assertEqual(self.post('/archive/begin',{'archive_id':key,'manifest':m}).status_code,200)
        self.assertEqual(self.post('/archive/chunk',{'archive_id':key,'table':'report','offset':1,'rows':rows['report'][:1]}).status_code,409)
        self.assertEqual(self.post('/archive/seal',{'archive_id':key}).status_code,409)
        altered={**rows['report'][0],'description':'wrong'}
        self.assertEqual(self.post('/archive/chunk',{'archive_id':key,'table':'report','offset':0,'rows':[altered]}).status_code,200)
        self.assertEqual(self.post('/archive/chunk',{'archive_id':key,'table':'report','offset':0,'rows':rows['report'][:1]}).status_code,409)
        self.assertEqual(self.post('/archive/receipt',{'archive_id':key}).json()['accepted'],False)
        with patch.dict(os.environ,{'STAFF_TELEGRAM_MIGRATION_ENABLED':'false'}):
            self.assertEqual(self.post('/archive/receipt',{'archive_id':key}).status_code,403)
            with patch.dict(os.environ,{'STAFF_TELEGRAM_BRIDGE_ENABLED':'false'}):
                self.assertEqual(self.post('/archive/receipt',{'archive_id':key}).status_code,503)
    def test_credential_transfer_encrypted_idempotent_and_preview_read_only(self):
        self.activate()
        private=rsa.generate_private_key(public_exponent=65537,key_size=2048).private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()).decode()
        info={'type':'service_account','project_id':'fixture','private_key_id':'fake','private_key':private,
              'client_email':'fixture@fixture.iam.gserviceaccount.com','client_id':'1234','token_uri':'https://oauth2.googleapis.com/token'}
        payload={'credential_json':json.dumps(info),'sheet_id':'fixture-sheet-id-long-enough-123'}
        with patch.dict(os.environ,{'STAFF_SHEET_READ_CREDENTIALS':'','STAFF_SHEET_ID':'','STAFF_SHEET_DIRECT_ENABLED':'false','STAFF_SHEET_TRANSFER_EXPECTED_ID':payload['sheet_id'],
            'STAFF_SHEET_TRANSFER_EXPECTED_EMAIL_SHA256':hashlib.sha256(info['client_email'].encode()).hexdigest()}):
            r=self.post('/source/credential-transfer',payload);self.assertEqual(r.status_code,200,r.text)
            self.assertEqual(r.json(),{'stored':True,'duplicate':False,'configured':True})
            self.assertTrue(self.post('/source/credential-transfer',payload).json()['duplicate'])
            self.assertTrue(source.direct_configured())
            self.assertEqual(self.post('/source/credential-transfer',{**payload,'sheet_id':'another-fixture-sheet-1234567'}).status_code,422)
            self.assertEqual(self.post('/source/credential-transfer',{**payload,'credential_json':json.dumps({**info,'token_uri':'https://not-google.example/token'})}).status_code,422)
            self.assertFalse(source.direct_enabled())
            before=self.db.personnel.read()
            with patch.object(source,'read_direct_snapshot',return_value=sample()):
                preview=self.post('/source/credential-preview').json()
            self.assertTrue(preview['valid']);self.assertTrue(preview['transferred']);self.assertTrue(preview['read_only'])
            self.assertEqual(preview['member_count'],3);self.assertEqual(self.db.personnel.read(),before)
            for path in self.directory.glob('staff_reader_private.sqlite3*'):
                self.assertNotIn(private.encode(),path.read_bytes())
            with patch.dict(os.environ,{'STAFF_SHEET_CREDENTIAL_TRANSFER_ENABLED':'false'}):
                self.assertEqual(self.post('/source/credential-transfer',payload).status_code,503)
    def test_new_request_evidence_atomically_site_owned(self):
        self.activate();self.link(3,91);self.link(4,93);self.link(2,92)
        body={'telegram_id':91,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'idempotency_key':'evidence:1','op':'request',
              'value':{'member_id':'HiTech:example','kind':'proof','description':'New file','attachments':[{'kind':'photo','file_id':'file_fixture_1','caption':'caption'}]}}
        one=self.post('/change',body)
        self.assertEqual(one.status_code,200,one.text);rid=one.json()['result_id']
        self.assertTrue(self.post('/change',body).json()['duplicate'])
        get={'telegram_id':91,'server_id':'hitech','request_id':rid}
        self.assertEqual(self.post('/evidence/read',get).json()['attachments'],body['value']['attachments'])
        self.assertEqual(self.post('/evidence/read',{**get,'telegram_id':92}).status_code,200)
        self.assertEqual(self.post('/evidence/read',{**get,'telegram_id':93,'server_id':'hitech-mobile'}).status_code,403)
        self.assertEqual(self.db.personnel.read()['requests'][rid]['attachment_count'],1)
        for path in self.directory.glob('personnel.sqlite3*'):
            self.assertNotIn(b'file_fixture_1',path.read_bytes())

    def test_unified_live_archive_history_and_file_detail(self):
        self.activate();self.link(3,91);self.link(4,93);self.link(2,92)
        rows,m,key=self.stage();self.post('/archive/seal',{'archive_id':key})
        h=hashlib.sha256(canonical(m)).hexdigest()
        self.assertEqual(self.post('/archive/accept',{'archive_id':key,'manifest_sha256':h,'confirm':True},self.headers).status_code,200)
        body={'telegram_id':91,'server_id':'hitech','revision':self.db.personnel.read()['revision'],'idempotency_key':'evidence:unified','op':'request',
              'value':{'member_id':'HiTech:example','kind':'proof','description':'New file','details':{'player_nick':'NewTarget','rule_point':'4.2'},'attachments':[{'kind':'photo','file_id':'file_fixture_1','caption':'caption'}]}}
        one=self.post('/change',body);self.assertEqual(one.status_code,200,one.text)
        rid=one.json()['result_id']
        exact=self.post('/reports/read',{'telegram_id':91,'server_id':'hitech','site_id':rid})
        self.assertEqual(exact.status_code,200,exact.text)
        report=exact.json()['rows'][0]
        self.assertEqual(report['member_id'],'HiTech:example')
        self.assertEqual(report['target_nick'],'NewTarget');self.assertEqual(report['rule'],'4.2')
        self.assertEqual(report['details']['player_nick'],'NewTarget')
        self.assertEqual(json.loads(report['files'])[0]['file'],'file_fixture_1')
        self.assertEqual(self.post('/reports/read',{'telegram_id':93,'server_id':'hitech-mobile','site_id':rid}).json()['rows'],[])
        self.assertEqual(len(self.post('/reports/read',{'telegram_id':91,'server_id':'hitech','kind':'proof','target_nick':'NewTarget','rule':'4.2'}).json()['rows']),1)
        args={'telegram_id':91,'server_id':'hitech','kind':'proof','limit':1}
        first=self.post('/reports/read',args)
        self.assertEqual(first.status_code,200,first.text);page=first.json()
        self.assertEqual(page['rows'][0]['source'],'site');num=page['rows'][0]['id'];self.assertGreaterEqual(num,10**12)
        self.assertEqual(page['rows'][0]['files'],'[]');self.assertEqual(page['rows'][0]['attachment_count'],1)
        self.assertEqual(self.post('/reports/read',args).json()['rows'][0]['id'],num)
        old=self.post('/reports/read',{**args,'cursor':page['next_cursor']}).json()
        self.assertEqual(old['rows'][0]['id'],1)
        detail=self.post('/reports/read',{**args,'report_id':num}).json()
        self.assertEqual(json.loads(detail['rows'][0]['files'])[0]['file'],'file_fixture_1')
        old_detail=self.post('/reports/read',{**args,'report_id':1}).json()
        self.assertEqual(json.loads(old_detail['rows'][0]['files'])[0]['file'],'fixture-file')
        other=self.post('/reports/read',{**args,'telegram_id':93,'server_id':'hitech-mobile','report_id':num})
        self.assertEqual(other.json()['rows'],[])
