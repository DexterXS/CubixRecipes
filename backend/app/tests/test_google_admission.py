"""Google ACL parser + real app entry points. No real Google calls or access changes."""
from base64 import b64encode
from datetime import datetime,timezone
from pathlib import Path
from types import ModuleType,SimpleNamespace
from unittest import mock
import json
import sys
import pytest
from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from app.auth import google_admission as ga
from app.auth.access_control import AccessControlStore
from app.api.routes import create_app
from app.auth.service import AuthService
from app.auth.permissions import ROOT_ADMIN_EMAIL

SHEET='fixture-sheet-id-long-enough-123'
INFO={'type':'service_account','token_uri':'https://oauth2.googleapis.com/token','client_email':'robot@fixture.iam.gserviceaccount.com','private_key_id':'fake-key-id'}
NOW=1_800_000_000
def named(i,email,role='reader',inherited=False):
    return {'id':str(i),'type':'user','emailAddress':email,'role':role,
            'permissionDetails':[{'permissionType':'file','role':role,'inherited':inherited}]}
def fake_sdk(monkeypatch,values):
    session=mock.Mock();session.__enter__=mock.Mock(return_value=session);session.__exit__=mock.Mock(return_value=None)
    session.get.side_effect=[mock.Mock(status_code=status,json=mock.Mock(return_value=data)) for status,data in values]
    make=mock.Mock()
    modules={name:ModuleType(name) for name in ('google','google.auth','google.auth.transport','google.auth.transport.requests','google.oauth2','google.oauth2.service_account')}
    modules['google.oauth2.service_account'].Credentials=SimpleNamespace(from_service_account_info=make)
    modules['google.auth.transport.requests'].AuthorizedSession=mock.Mock(return_value=session)
    for k,v in modules.items():monkeypatch.setitem(sys.modules,k,v)
    return session,make
FILE={'id':SHEET,'mimeType':'application/vnd.google-apps.spreadsheet','trashed':False}
def test_parser_pagination_explicit_only_and_no_email_persistence(monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    owner={'id':'owner','type':'user','emailAddress':'owner@example.test','role':'owner'}
    first={'permissions':[owner,named(1,'FiXture@example.test'),named(2,'inherited@example.test',inherited=True),
              {'id':'group','type':'group','emailAddress':'team@example.test','role':'reader'},
              {'id':'public','type':'anyone','role':'reader'}],'nextPageToken':'page2'}
    second={'permissions':[named(3,'second@example.test','writer'),
              named(4,INFO['client_email']),{**named(5,'expired@example.test'),'expirationTime':'2000-01-01T00:00:00Z'},
              {**named(6,'deleted@example.test'),'deleted':True},{'id':'domain','type':'domain','role':'reader'}]}
    session,make=fake_sdk(monkeypatch,[(200,FILE),(200,first),(200,second)])
    result=ga.read_acl(INFO,SHEET,NOW)
    assert result['status']=='valid' and result['allowed_count']==3 and result['ignored_count']==7
    assert set(result['emails'])=={ga._digest('email',x) for x in ('owner@example.test','fixture@example.test','second@example.test')}
    assert '@' not in json.dumps(result)
    assert make.call_args.kwargs['scopes']==[ga.DRIVE_SCOPE]
    assert session.get.call_count==3
    assert all(c.kwargs['allow_redirects'] is False for c in session.get.call_args_list)
    assert session.get.call_args.kwargs['params']['pageToken']=='page2'
    assert all(SHEET in c.args[0] for c in session.get.call_args_list)
    session.post.assert_not_called();session.patch.assert_not_called();session.delete.assert_not_called()
@pytest.mark.parametrize('bad_pages',[
    [(200,{'permissions':[named(1,'x@example.test')],'nextPageToken':'again'}),(503,{})],
    [(200,{'permissions':[named(1,'x@example.test')],'nextPageToken':'again'}),(200,{'permissions':[],'nextPageToken':'again'})],
    [(200,{'permissions':[{'id':'x','type':'user','role':'reader'}]})],
    [(200,{'permissions':[{'id':'x','type':'user','role':'reader','emailAddress':'unknown@example.test'}]})],
    [(200,{'permissions':[named(1,'not-owner@example.test')]})],
])
def test_incomplete_or_unproven_direct_acl_fails_closed(monkeypatch,bad_pages):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    fake_sdk(monkeypatch,[(200,FILE),*bad_pages])
    with pytest.raises(ga.AdmissionUnavailable):ga.read_acl(INFO,SHEET,NOW)
def test_site_real_middleware_modes_preview_revocation_and_owner_fallback(tmp_path,monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS',json.dumps(INFO))
    monkeypatch.setenv('STAFF_SHEET_ID',SHEET)
    monkeypatch.setenv('STAFF_TELEGRAM_BOT_USERNAME','OfficialFixtureBot')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_ENABLED','true')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_SECRET','fixture-bridge-secret-long-enough-123456789')
    monkeypatch.setenv('STAFF_SHEET_DIRECT_ENABLED','true')
    monkeypatch.setenv('DATABASE_URL',f'sqlite:///{tmp_path}/users.db')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    fixed=[NOW];emails={'staff@example.test'};fail=[False]
    def reader(info,sheet,now):
        if fail[0]:raise ga.AdmissionUnavailable('fixture source error')
        body={'source':ga._fingerprint(info,sheet),'emails':sorted(ga._digest('email',e) for e in emails),
            'allowed_count':len(emails),'ignored_count':2,'checked_at':now,'expires_at':now+ga.TTL,'status':'valid'}
        return {**body,'preview_hash':ga._digest('preview',ga._canonical(body))}
    monkeypatch.setattr(ga,'read_acl',reader)
    monkeypatch.setattr(ga,'now_ts',lambda:fixed[0])
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    staff=auth.upsert_google_user({'sub':'staff','email':'staff@example.test'})
    outsider=auth.upsert_google_user({'sub':'out','email':'outsider@example.test'})
    # Staff has explicit existing app permission, not automatically granted by ACL.
    from app.auth.role_policy import claim,review
    with auth._require_session_factory()() as db:
        claim(db,staff.id,'FixtureStaff','hitech');review(db,staff.id,True,'admin')
        claim(db,outsider.id,'FixtureOutsider','hitech');review(db,outsider.id,True,'admin')
    from app.staff.telegram_bridge import BridgeStore
    database=BridgeStore(tmp_path/'.cubixrecipes_admin'/'personnel.sqlite3')
    code=database.start_link(staff.id,False)['code'];database.consume_code(91,code,staff.id)
    bridge_headers={'X-Staff-Bot-Secret':'fixture-bridge-secret-long-enough-123456789'}
    app=create_app(config_path=str(tmp_path/'config.json'))
    def client(user=None):
        c=TestClient(app,base_url='https://testserver')
        if user:c.cookies.set('session',TimestampSigner('fixture-key').sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    with client(root) as admin,client(staff) as allowed,client(outsider) as denied,client() as anon:
        endpoint='/api/admin/admission-policy'
        assert admin.get(endpoint).json()['mode']=='manual'
        assert denied.get('/api/auth/me').json()['access_allowed'] is True
        key=allowed.post('/api/mcp/keys',json={'label':'fixture-key','days':1})
        assert key.status_code==200,key.text
        bearer={'Authorization':'Bearer '+key.json()['token']}
        rpc={'jsonrpc':'2.0','id':1,'method':'initialize','params':{}}
        assert allowed.post('/api/mcp',headers=bearer,json=rpc).status_code==200
        assert admin.get('/api/admin/access').status_code==200
        assert denied.get('/api/admin/access').status_code==403
        assert anon.get(endpoint).status_code==401
        assert denied.get(endpoint).status_code==403
        assert denied.post(endpoint+'/preview').status_code==403
        assert anon.get('/api/auth/me').json()['telegram_bot_username']=='OfficialFixtureBot'
        assert admin.put(endpoint,json={'mode':'google_sheet','preview_hash':'0'*64,'confirm':True}).status_code==409
        p=admin.post(endpoint+'/preview');assert p.status_code==200,p.text
        j=p.json();assert j['mode']=='manual' and j['google']['allowed_count']==1
        assert 'staff@example.test' not in p.text
        assert denied.get('/api/auth/me').json()['access_allowed'] is True
        # Preview must not admit; stale/mismatched lists cannot be applied.
        emails.add('new@example.test')
        assert admin.put(endpoint,json={'mode':'google_sheet','preview_hash':j['preview_hash'],'confirm':True}).status_code==409
        emails.remove('new@example.test')
        p=admin.post(endpoint+'/preview').json()
        changed=admin.put(endpoint,json={'mode':'google_sheet','preview_hash':p['preview_hash'],'confirm':True})
        assert changed.status_code==200,changed.text
        assert changed.json()['mode']=='google_sheet'
        me=allowed.get('/api/auth/me').json();assert me['access_allowed'] is True and me['user']['role']=='admin'
        assert allowed.post('/api/personnel/telegram/resolve',headers=bridge_headers,json={'telegram_id':91,'server_id':'hitech'}).status_code==200
        me=denied.get('/api/auth/me').json()
        assert me['authenticated'] and not me['access_allowed'] and me['access_denied_reason']=='not_in_personnel_sheet'
        assert me['user']['permissions']==[]
        r=denied.get('/api/servers');assert r.status_code==403 and 'таблице персонала' in r.text
        assert denied.post('/api/auth/identity',json={'nick':'Example','server':'hitech'}).status_code==403
        # No privileged exception for non-root legacy admin.
        assert denied.get('/api/admin/access').status_code==403
        # Remove email at source, expiry forces refresh on the SAME session.
        emails.clear();fixed[0]+=ga.TTL+1
        assert allowed.get('/api/auth/me').json()['access_denied_reason']=='not_in_personnel_sheet'
        assert allowed.get('/api/servers').status_code==403
        assert allowed.post('/api/mcp',headers=bearer,json=rpc).status_code==403
        assert allowed.post('/api/personnel/telegram/resolve',headers=bridge_headers,json={'telegram_id':91,'server_id':'hitech'}).status_code==403
        assert admin.get('/api/servers').status_code==200 # owner break glass always
        # Complete snapshot failure denies, not stale grant/manual fallback.
        fail[0]=True;fixed[0]+=ga.TTL+1
        assert allowed.get('/api/auth/me').json()['access_denied_reason']=='personnel_sheet_unavailable'
        assert admin.get(endpoint).json()['google']['status']=='error'
        assert admin.put(endpoint,json={'mode':'manual'}).status_code==200
        assert allowed.get('/api/auth/me').json()['access_allowed'] is True
        assert denied.get('/api/auth/me').json()['access_allowed'] is True
    for f in (tmp_path/'.cubixrecipes_admin').glob('admission_policy.sqlite3*'):
        assert b'staff@example.test' not in f.read_bytes() and b'outsider@example.test' not in f.read_bytes()

def make_fixture_acl(info,sheet,now,emails=('staff@example.test',),expires=None):
    body={'source':ga._fingerprint(info,sheet),'emails':sorted(ga._digest('email',x) for x in emails),
          'allowed_count':len(emails),'ignored_count':0,'checked_at':now,
          'expires_at':now+ga.TTL if expires is None else expires,'status':'valid'}
    return {**body,'preview_hash':ga._digest('preview',ga._canonical(body))}

def test_acl_expiry_and_source_change_during_read_do_not_admit(tmp_path,monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS',json.dumps(INFO))
    monkeypatch.setenv('STAFF_SHEET_ID',SHEET)
    clock=[NOW];mode=['normal']
    def reader(info,sheet,now):
        body=make_fixture_acl(info,sheet,now)
        if mode[0]=='late':clock[0]+=301
        if mode[0]=='expired':clock[0]+=2;body=make_fixture_acl(info,sheet,now,expires=now+1)
        if mode[0]=='source':monkeypatch.setenv('STAFF_SHEET_ID','other-fixture-sheet-id-1234567')
        return body
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    store=ga.GoogleAdmissionStore(tmp_path/'cache.sqlite3',tmp_path/'credentials.sqlite3',reader=reader,clock=lambda:clock[0],mode_store=ga.AuthDatabaseMode(auth))
    user={'email':'staff@example.test','is_root_admin':False}
    p=store.preview();assert p['google']['valid']
    assert store.apply({'mode':'google_sheet','preview_hash':p['preview_hash'],'confirm':True})['mode']=='google_sheet'
    assert store.decision(user)==(True,None)
    clock[0]+=ga.TTL+1
    mode[0]='late'
    assert store.decision(user)==(False,'personnel_sheet_unavailable')
    assert not store.status()['google']['valid']
    clock[0]+=ga.RETRY+1;mode[0]='expired'
    assert store.decision(user)==(False,'personnel_sheet_unavailable')
    clock[0]+=ga.RETRY+1;mode[0]='source'
    assert store.decision(user)==(False,'personnel_sheet_unavailable')
    assert not store.status()['google']['valid']

def test_authoritative_mode_survives_lost_cache_restart_and_manual_fallback(tmp_path,monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS',json.dumps(INFO))
    monkeypatch.setenv('STAFF_SHEET_ID',SHEET)
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    authority=ga.AuthDatabaseMode(auth)
    cache=tmp_path/'cache.sqlite3';credentials=tmp_path/'credentials.sqlite3';clock=[NOW]
    source_ok=[True]
    def reader(info,sheet,now):
        if not source_ok[0]:raise ga.AdmissionUnavailable()
        return make_fixture_acl(info,sheet,now)
    store=ga.GoogleAdmissionStore(cache,credentials,reader=reader,clock=lambda:clock[0],mode_store=authority)
    assert authority.load() is None and store.mode()=='manual'
    p=store.preview();store.apply({'mode':'google_sheet','preview_hash':p['preview_hash'],'confirm':True})
    assert authority.load()=='google_sheet'
    for f in tmp_path.glob('cache.sqlite3*'):f.unlink()
    source_ok[0]=False
    store=ga.GoogleAdmissionStore(cache,credentials,reader=reader,clock=lambda:clock[0],mode_store=ga.AuthDatabaseMode(AuthService(f'sqlite:///{tmp_path}/users.db')))
    assert store.mode()=='google_sheet'
    access=AccessControlStore(tmp_path/'missing_manual.json',store)
    assert not access.is_allowed({'email':'outsider@example.test'})
    assert not access.is_allowed({'email':'staff@example.test'})
    assert access.is_allowed({'email':ROOT_ADMIN_EMAIL,'is_root_admin':True})
    source_ok[0]=True;clock[0]+=ga.RETRY+1
    assert access.is_allowed({'email':'staff@example.test'})
    assert not access.is_allowed({'email':'outsider@example.test'})
    # Cache may again disappear; only explicit owner-driven manual changes authority.
    for f in tmp_path.glob('cache.sqlite3*'):f.unlink()
    assert store.apply({'mode':'manual'})['mode']=='manual'
    assert authority.load()=='manual'
    assert access.is_allowed({'email':'outsider@example.test'})

def test_preview_expiry_during_apply_leaves_manual_mode(tmp_path,monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS',json.dumps(INFO))
    monkeypatch.setenv('STAFF_SHEET_ID',SHEET)
    auth=AuthService(f'sqlite:///{tmp_path}/users.db');clock=[NOW];delayed=[False]
    def reader(info,sheet,now):
        body=make_fixture_acl(info,sheet,now)
        if delayed[0]:clock[0]+=301
        return body
    st=ga.GoogleAdmissionStore(tmp_path/'cache.sqlite3',tmp_path/'credentials.sqlite3',reader=reader,clock=lambda:clock[0],mode_store=ga.AuthDatabaseMode(auth))
    p=st.preview();delayed[0]=True
    with pytest.raises(ga.AdmissionUnavailable):st.apply({'mode':'google_sheet','preview_hash':p['preview_hash'],'confirm':True})
    assert st.mode()=='manual' and ga.AuthDatabaseMode(auth).load() is None

def test_google_sub_recycled_email_never_inherits_roles_or_identity(tmp_path,monkeypatch):
    from app.auth.role_policy import claim,review
    from app.auth.database import UserRecord
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    original=auth.upsert_google_user({'sub':'old-principal','email':'staff@example.test','email_verified':True})
    with auth._require_session_factory()() as db:
        claim(db,original.id,'Staff','hitech');review(db,original.id,True,'admin')
    root=auth.upsert_google_user({'sub':'owner-principal','email':ROOT_ADMIN_EMAIL,'email_verified':True})
    before=auth.get_user(original.id).as_dict()
    for email in ('staff@example.test',ROOT_ADMIN_EMAIL):
        with pytest.raises(ValueError):auth.upsert_google_user({'sub':'different-principal','email':email,'email_verified':True})
    assert auth.get_user(original.id).as_dict()==before
    assert auth.get_user(root.id).is_root_admin
    same=auth.upsert_google_user({'sub':'old-principal','email':'staff@example.test','email_verified':True})
    assert same.id==original.id and same.role=='admin' and same.identity['status']=='verified'
    with auth._require_session_factory()() as db:
        legacy=UserRecord(google_sub='',email='legacy@example.test',role='default');db.add(legacy);db.commit();legacy_id=legacy.id
    with pytest.raises(ValueError):auth.upsert_google_user({'sub':'legacy-principal','email':'legacy@example.test','email_verified':False})
    first=auth.upsert_google_user({'sub':'legacy-principal','email':'legacy@example.test','email_verified':True})
    assert first.id==legacy_id
    with pytest.raises(ValueError):auth.upsert_google_user({'sub':'another-principal','email':'legacy@example.test','email_verified':True})

def test_authority_read_failure_never_uses_valid_cache(tmp_path,monkeypatch):
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-key')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS',json.dumps(INFO))
    monkeypatch.setenv('STAFF_SHEET_ID',SHEET)
    auth=AuthService(f'sqlite:///{tmp_path}/users.db')
    authority=ga.AuthDatabaseMode(auth)
    store=ga.GoogleAdmissionStore(tmp_path/'cache.sqlite3',tmp_path/'credentials.sqlite3',
        reader=lambda info,sheet,now:make_fixture_acl(info,sheet,now),clock=lambda:NOW,mode_store=authority)
    p=store.preview();store.apply({'mode':'google_sheet','preview_hash':p['preview_hash'],'confirm':True})
    assert store.decision({'email':'staff@example.test'})==(True,None)
    with mock.patch.object(authority,'load',side_effect=RuntimeError('fixture authority outage')):
        assert store.mode()=='google_sheet'
        assert store.decision({'email':'staff@example.test'})==(False,'personnel_sheet_unavailable')
        assert store.decision({'email':ROOT_ADMIN_EMAIL,'is_root_admin':True})==(True,None)
        assert not store.status()['google']['valid']
        assert store.refresh_if_due()=='unavailable'
