"""Actual app auth middleware, opt-in access policy, selected-server enforcement."""
import copy,json
from base64 import b64encode
from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
import pytest
from app.api.routes import create_app
from app.api.staff import router as staff_router
from app.auth.service import AuthService
from app.auth.permissions import ROOT_ADMIN_EMAIL
from app.auth.role_policy import claim,review,policy,save
from app.auth import hybrid_access
from app.staff import store,source,writer
from app.tests.test_staff import ROOT,MEMBER,OTHER
from app.tests.test_staff_global_bindings import matching_snapshot,PC,MOBILE


@pytest.fixture
def env(tmp_path,monkeypatch):
    url=f'sqlite:///{tmp_path}/users.db';secret='fixture-hybrid'
    monkeypatch.setenv('DATABASE_URL',url);monkeypatch.setenv('AUTH_SESSION_SECRET',secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    monkeypatch.setattr(source,'configured',lambda:False)
    monkeypatch.setattr(writer,'ready',lambda:False)
    auth=AuthService(url)
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    owner=auth.upsert_google_user({'sub':'staff','email':MEMBER['email']})
    other=auth.upsert_google_user({'sub':'other','email':OTHER['email']})
    pending=auth.upsert_google_user({'sub':'pending','email':'pending@example.test'})
    with auth._require_session_factory()() as db:
        claim(db,owner.id,'Example','hitech');review(db,owner.id,True,'admin')
        claim(db,other.id,'Other','hitech-mobile');review(db,other.id,True,'helper')
        claim(db,pending.id,'Example','hitech-mobile')
    directory=tmp_path/'.cubixrecipes_admin';db=store.Store(directory/'personnel.sqlite3')
    def seed(s):
        p=matching_snapshot()
        p['roster'][3][1]='Админ' # PC Example, independent source rank
        p['roster'][-1][1]='Хелпер'
        store.apply_sync(s,p,ROOT,store.digest(p))
        store.bind(s,ROOT,{'member_id':PC,'email':owner.email,'manager':True})
    db.change(0,seed)
    app=create_app(config_path=str(tmp_path/'config.json'));app.include_router(staff_router)
    def client(user=None):
        c=TestClient(app,base_url='https://testserver')
        if user:c.cookies.set('session',TimestampSigner(secret).sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    with client(root) as admin,client(owner) as staff,client(other) as stranger,client(pending) as pending_c,client() as anon:
        added=admin.post('/api/servers',json={'name':'hitech-mobile'})
        assert added.status_code==200,added.text
        yield auth,db,admin,staff,stranger,pending_c,anon,owner,other,pending,root


def config(c,id):
    res=c.get(f'/api/admin/account-access/{id}')
    assert res.status_code==200,res.text
    return res.json()


def draft(config,mode='auto'):
    return {k:copy.deepcopy(config[k]) for k in ('revision','servers','global')}|{'mode':mode}


def preview(c,id,d):
    res=c.post(f'/api/admin/account-access/{id}/preview',json=d)
    assert res.status_code==200,res.text
    return res.json()


def commit(c,id,d,p):
    return c.put(f'/api/admin/account-access/{id}',json={**d,'preview_hash':p['preview_hash'],'confirm':True})


def h(server):return {'X-Server-Id':server}


def test_default_legacy_unchanged_root_only_and_preview_no_write(env):
    auth,db,admin,staff,stranger,pending,anon,owner,*_=env
    before=auth.get_user(owner.id).as_dict()
    assert before['access_mode'] is None
    for client,status in [(anon,401),(staff,403),(stranger,403),(pending,403)]:
        assert client.get(f'/api/admin/account-access/{owner.id}').status_code==status
    current=config(admin,owner.id)
    assert current['mode']=='legacy' and current['revision']==0
    assert all(v['permissions']==before['permissions'] for v in current['current'].values())
    d=draft(current);p=preview(admin,owner.id,d)
    assert auth.get_user(owner.id).access_mode is None
    assert 'recipes:edit' in p['removed']['hitech']
    assert staff.get('/api/auth/me',headers=h('hitech-mobile')).json()['user']['permissions']==before['permissions']
    assert db.read()['revision']==1
    assert admin.put(f'/api/admin/account-access/{owner.id}',json={**d,'preview_hash':p['preview_hash'],'confirm':False}).status_code==422
    assert auth.get_user(owner.id).access_mode is None


def test_auto_rank_per_server_critical_manual_deny_wins_and_live_mcp(env):
    auth,db,admin,staff,*rest=env
    owner=rest[3]
    assert owner.email==MEMBER['email']
    d=draft(config(admin,owner.id))
    d['servers']['hitech']['overrides']={'tab:technical':'allow','mcp:use':'allow','recipes:edit':'allow','staff:manage':'allow','staff:discipline':'allow'}
    d['servers']['hitech-mobile']['overrides']={'staff:request':'deny','tab:technical':'allow','mcp:use':'deny'}
    p=preview(admin,owner.id,d)
    assert p['after']['hitech']['role']=='admin'
    assert p['after']['hitech-mobile']['role']=='helper'
    assert 'recipes:edit' in p['after']['hitech']['permissions']
    assert 'prices:manage' not in p['after']['hitech']['permissions']
    assert 'staff:request' not in p['after']['hitech-mobile']['permissions']
    assert 'roles:manage' not in p['after']['hitech']['permissions']
    res=commit(admin,owner.id,d,p);assert res.status_code==200,res.text
    assert res.json()['revision']==1 and res.json()['audit'][0]['mode']=='auto'
    assert auth.get_user(owner.id).role=='admin' # legacy role not overwritten
    me=staff.get('/api/auth/me',headers=h('hitech-mobile')).json()['user']
    assert me['role']=='helper' and 'recipes:edit' not in me['permissions']
    assert set(me['server_access'])=={'hitech','hitech-mobile'}
    unknown=staff.get('/api/auth/me',headers=h('unknown')).json()['user']
    assert 'unknown' not in unknown['server_access'] and unknown['permissions']==['view']
    assert staff.get('/api/mcp/keys',headers=h('hitech')).status_code==200
    assert staff.get('/api/mcp/keys',headers=h('hitech-mobile')).status_code==403
    # Legacy archive is globally indexed, not scoped to the X-Server-Id.
    # An automatic itemdb tab is insufficient to access it.
    assert staff.get('/api/item-intelligence/items',headers=h('hitech')).status_code==403
    key=staff.post('/api/mcp/keys',headers=h('hitech'),json={'label':'fixture-key','days':1})
    assert key.status_code==200,key.text
    bearer={'Authorization':'Bearer '+key.json()['token']}
    rpc={'jsonrpc':'2.0','id':1,'method':'initialize','params':{}}
    assert staff.post('/api/mcp',headers=bearer,json=rpc).status_code==200
    def mcp_call(name,arguments):
        return staff.post('/api/mcp',headers=bearer,json={'jsonrpc':'2.0','id':2,'method':'tools/call','params':{'name':name,'arguments':arguments}})
    listed=staff.post('/api/mcp',headers=bearer,json={'jsonrpc':'2.0','id':2,'method':'tools/list','params':{}}).json()['result']['tools']
    assert 'export_drafts' not in {t['name'] for t in listed}
    assert mcp_call('export_drafts',{'ids':['fixture']}).json()['result']['isError']
    assert staff.post('/api/mcp',headers={**bearer,**h('hitech-mobile')},json=rpc).status_code==403
    v=staff.get('/api/personnel',headers=h('hitech')).json()
    assert set(v['own'])=={PC,MOBILE} and v['managed_servers']==['HiTech']
    # Select PC, submit target Mobile with denied request permission.
    original=db.read()
    request={'member_id':MOBILE,'kind':'weekly','description':'Denied on other server'}
    response=staff.post('/api/personnel/change',headers=h('hitech'),json={'revision':original['revision'],'op':'request','value':request})
    assert response.status_code==403 and db.read()==original
    # Change verified account role on the roster: new requests derive the change.
    db.change(original['revision'],lambda s:s['members'][PC].update(active=False))
    me2=staff.get('/api/auth/me',headers=h('hitech')).json()['user']
    assert me2['server_access']['hitech']['status']=='unresolved'
    assert me2['permissions']==['view']
    assert staff.get('/api/mcp/keys',headers=h('hitech')).status_code==403
    assert staff.post('/api/mcp',headers=bearer,json=rpc).status_code==403


def test_preview_stale_policy_root_guard_and_tab_dependency(env):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    assert admin.get(f'/api/admin/account-access/{root.id}').status_code==403
    d=draft(config(admin,owner.id))
    d['servers']['hitech']['overrides']={'tab:editor':'deny','tab:recipe':'deny','templates:create':'allow'}
    p=preview(admin,owner.id,d)
    assert 'templates:create' not in p['after']['hitech']['permissions']
    # Invalid root-only or global key in a server-specific override cannot be saved.
    bad=copy.deepcopy(d);bad['servers']['hitech']['overrides']['roles:manage']='allow'
    assert admin.post(f'/api/admin/account-access/{owner.id}/preview',json=bad).status_code==422
    with auth._require_session_factory()() as session:
        matrix=policy(session);matrix['roles']['admin'].remove('tab:entities');save(session,matrix)
    assert commit(admin,owner.id,d,p).status_code==409
    p2=preview(admin,owner.id,d)
    assert commit(admin,owner.id,d,p2).status_code==200
    assert commit(admin,owner.id,d,p2).status_code==409


def test_auto_conflict_and_unverified_fail_closed_manual_explicit_only(env):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    d=draft(config(admin,owner.id))
    d['servers']['hitech']['overrides']={'recipes:edit':'allow'}
    # Conflicting verified owner on Mobile prevents cross-server auto grants.
    with auth._require_session_factory()() as session:
        review(session,pending_user.id,True,'helper')
    p=preview(admin,owner.id,d)
    assert p['after']['hitech']['status']=='conflict' and p['after']['hitech']['permissions']==['view']
    assert commit(admin,owner.id,d,p).status_code==200
    assert staff.get('/api/personnel',headers=h('hitech')).status_code==403
    # Explicit manual per-server mode can use account-level permissions, not need roster.
    current=config(admin,owner.id);manual=draft(current,'manual')
    manual['servers']['hitech']['role']='helper';manual['servers']['hitech-mobile']['role']='default'
    manual['servers']['hitech']['overrides']={}
    m=preview(admin,owner.id,manual)
    assert 'tab:staff' in m['after']['hitech']['permissions'] and 'tab:staff' not in m['after']['hitech-mobile']['permissions']
    assert commit(admin,owner.id,manual,m).status_code==200
    assert staff.get('/api/personnel',headers=h('hitech-mobile')).status_code==403
    # Restoring legacy is explicit and returns exactly the legacy matrix rights.
    restore=draft(config(admin,owner.id),'legacy')
    r=preview(admin,owner.id,restore)
    assert commit(admin,owner.id,restore,r).status_code==200
    assert staff.get('/api/auth/me',headers=h('hitech-mobile')).json()['user']['role']=='admin'


def test_pending_policy_cannot_activate_and_whitelist_preview_is_independent(env):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    proposed=draft(config(admin,pending_user.id))
    assert admin.post(f'/api/admin/account-access/{pending_user.id}/preview',json=proposed).status_code==422
    # Simulate a pre-existing legacy admin admitted by old compatibility bypass,
    # then preview opt-in without silently adding that email to the whitelist.
    from app.auth.database import PlayerIdentityRecord
    with auth._require_session_factory()() as session:
        session.delete(session.get(PlayerIdentityRecord,owner.id));session.commit()
    assert admin.put('/api/admin/access',json={'whitelist_enabled':True,'whitelist_emails':[]}).status_code==200
    assert staff.get('/api/auth/me',headers=h('hitech')).json()['access_allowed'] is True
    d=draft(config(admin,owner.id));p=preview(admin,owner.id,d)
    assert p['whitelist_before'] is True and p['whitelist_after'] is False
    # Changing whitelist after the preview invalidates the consent fingerprint.
    assert admin.put('/api/admin/access',json={'whitelist_enabled':True,'whitelist_emails':[owner.email]}).status_code==200
    assert commit(admin,owner.id,d,p).status_code==409
    updated=preview(admin,owner.id,d)
    assert updated['whitelist_after'] is True
    assert commit(admin,owner.id,d,updated).status_code==200
    assert staff.get('/api/auth/me',headers=h('hitech')).json()['access_allowed'] is True


def test_archive_requires_explicit_global_grants_not_selected_rank(env):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    d=draft(config(admin,owner.id),'manual')
    d['servers']['hitech']['role']='admin'
    d['servers']['hitech']['overrides']={'resources:edit':'allow'}
    d['global']['overrides']={'archive:intelligence:read':'allow'}
    p=preview(admin,owner.id,d)
    assert 'archive:intelligence:read' in p['after']['hitech']['permissions']
    assert 'archive:intelligence:edit' not in p['after']['hitech']['permissions']
    assert commit(admin,owner.id,d,p).status_code==200
    # Auth middleware refuses global archive mutation even with local resources:edit.
    assert staff.patch('/api/item-intelligence/items/123',headers=h('hitech'),json={}).status_code==403


def test_missing_or_new_server_does_not_inherit_legacy_admin_role(env):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    d=draft(config(admin,owner.id),'manual')
    d['servers'].pop('hitech-mobile')
    p=preview(admin,owner.id,d)
    assert p['after']['hitech-mobile']=={'role':'default','permissions':['view'],'status':'unresolved'}
    assert commit(admin,owner.id,d,p).status_code==200
    added=admin.post('/api/servers',json={'name':'new-test-server'})
    assert added.status_code==200,added.text
    me=staff.get('/api/auth/me',headers=h('new-test-server')).json()['user']
    assert me['server_access']['new-test-server']['status']=='unresolved'
    assert me['permissions']==['view']


def test_mcp_scope_filters_legacy_and_active_grants():
    from types import SimpleNamespace
    from app.mcp.tools import scoped_tool_allowed,descriptors
    legacy={'role':'admin','permissions':['templates:create'],'access_mode':'legacy'}
    opted={**legacy,'access_mode':'auto','permissions':['templates:create','tab:recipe','mcp:use','tab:technical']}
    assert scoped_tool_allowed(legacy,'export_drafts')
    assert not scoped_tool_allowed(opted,'export_drafts')
    assert not scoped_tool_allowed(opted,'find_recipes')
    assert not scoped_tool_allowed(opted,'get_recipe_design_rules')
    assert scoped_tool_allowed(opted,'create_draft')
    editor={**opted,'permissions':opted['permissions']+['tab:editor','files:download']}
    assert scoped_tool_allowed(editor,'export_drafts')
    assert scoped_tool_allowed(editor,'find_recipes')
    assert not scoped_tool_allowed(editor,'list_recipes',SimpleNamespace(stage=2))
    names={x['name'] for x in descriptors(opted)}
    assert 'export_drafts' not in names and 'create_draft' in names


def test_integrated_telegram_gate_direct_preview_and_hybrid_target_scope(env,monkeypatch):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    for name in ('STAFF_SHEET_DIRECT_ENABLED','STAFF_SHEET_READ_CREDENTIALS','STAFF_SHEET_ID',
                 'STAFF_TELEGRAM_BRIDGE_ENABLED','STAFF_TELEGRAM_BRIDGE_SECRET','STAFF_TELEGRAM_AUTOMATION_ENABLED'):
        monkeypatch.delenv(name,raising=False)
    base=db.read()
    prefix='/api/personnel/telegram'
    assert anon.get(prefix+'/link/status').status_code==401
    assert anon.post(prefix+'/source/preview',json={}).status_code==401
    assert anon.post(prefix+'/resolve',json={'telegram_id':123,'server_id':'hitech'}).status_code==503
    status=staff.get(prefix+'/link/status',headers=h('hitech'))
    assert status.status_code==200 and status.json()['available'] is False
    assert staff.post(prefix+'/link/start',headers=h('hitech'),json={'notifications_enabled':True}).status_code==503
    assert staff.post(prefix+'/source/preview',headers=h('hitech'),json={}).status_code==403
    assert admin.post(prefix+'/source/preview',headers=h('hitech'),json={}).json()['configured'] is False
    # Direct credentials present but gate remains off. Test proof without changing data.
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS','fixture-not-real')
    monkeypatch.setenv('STAFF_SHEET_ID','fixture-not-real')
    monkeypatch.setattr(source,'read_direct_snapshot',matching_snapshot)
    proof=admin.post(prefix+'/source/preview',headers=h('hitech'),json={}).json()
    assert proof['valid'] is True and proof['direct_enabled'] is False and proof['member_count']==3
    assert db.read()==base
    monkeypatch.setenv('STAFF_SHEET_DIRECT_ENABLED','true')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_ENABLED','true')
    secret='fixture-secret-only-not-a-real-credential-123'
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_SECRET',secret)
    token={'X-Staff-Bot-Secret':secret}
    # A service client never needs a browser cookie, but wrong secret is rejected.
    assert anon.post(prefix+'/resolve',headers={'X-Staff-Bot-Secret':'invalid'},json={'telegram_id':123,'server_id':'hitech'}).status_code==401
    assert anon.post(prefix+'/source/preview',headers=token,json={}).status_code==401
    d=draft(config(admin,owner.id));d['servers']['hitech-mobile']['overrides']={'staff:request':'deny'}
    p=preview(admin,owner.id,d);assert commit(admin,owner.id,d,p).status_code==200
    issued=staff.post(prefix+'/link/start',headers=h('hitech'),json={'notifications_enabled':True})
    assert issued.status_code==200, issued.text
    challenge=issued.json()['code']
    consume={'telegram_id':123,'code':challenge,'server_id':'hitech'}
    assert anon.post(prefix+'/link/consume',headers=token,json=consume).status_code==200
    assert anon.post(prefix+'/link/consume',headers=token,json=consume).status_code!=200
    # Read each scope with the verified link. Cross-server request deny is enforced.
    mobile=anon.post(prefix+'/read',headers=token,json={'telegram_id':123,'server_id':'hitech-mobile','sections':['members']})
    assert mobile.status_code==200,mobile.text
    assert [m['id'] for m in mobile.json()['members']]==[MOBILE]
    assert all('email' not in m for m in mobile.json()['members'])
    assert 'staff:request' not in mobile.json()['permissions']
    change={'telegram_id':123,'server_id':'hitech-mobile','revision':db.read()['revision'],'idempotency_key':'fixture-mobile','op':'request','value':{'member_id':MOBILE,'kind':'weekly','description':'fixture'}}
    assert anon.post(prefix+'/change',headers=token,json=change).status_code==403
    change.update(server_id='hitech',idempotency_key='fixture-pc',value={'member_id':PC,'kind':'weekly','description':'fixture'})
    ok=anon.post(prefix+'/change',headers=token,json=change)
    assert ok.status_code==200,ok.text
    assert anon.post(prefix+'/change',headers=token,json=change).json()['duplicate'] is True
    assert staff.post(prefix+'/link/revoke',headers=h('hitech'),json={}).status_code==200
    assert anon.post(prefix+'/read',headers=token,json={'telegram_id':123,'server_id':'hitech','sections':['members']}).status_code==403
    # No production, game or external service; checked with local state/fixtures.


def test_integrated_staged_migration_disabled_and_root_guard(env,monkeypatch):
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    for name in ('STAFF_SHEET_DIRECT_ENABLED','STAFF_SHEET_READ_CREDENTIALS','STAFF_SHEET_ID',
                 'STAFF_TELEGRAM_BRIDGE_ENABLED','STAFF_TELEGRAM_BRIDGE_SECRET','STAFF_TELEGRAM_MIGRATION_ENABLED','STAFF_TELEGRAM_AUTOMATION_ENABLED'):
        monkeypatch.delenv(name,raising=False)
    prefix='/api/personnel/telegram'; secret='fixture-only-long-migration-secret-not-real'
    token={'X-Staff-Bot-Secret':secret}
    body={'batch_key':'legacy-fixture:owner-review','links':[{'telegram_id':991,'nick':'Example','server':'HiTech','approved_by':100,'approval_ref':'join:123','history':{'pending_requests':[{'legacy_report_id':77,'kind':'problem','created':'2026-12-26T10:00:00Z','description':'Fixture issue','details':{'incident_date':'2026-12-26'}}]}}]}
    before=db.read()
    assert anon.post(prefix+'/migration/stage',headers=token,json=body).status_code==503
    monkeypatch.setenv('STAFF_TELEGRAM_MIGRATION_ENABLED','true')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_SECRET',secret)
    assert anon.post(prefix+'/migration/stage',json=body).status_code==401
    stage=anon.post(prefix+'/migration/stage',headers=token,json=body)
    assert stage.status_code==200,stage.text
    assert stage.json()['candidates']==1
    assert anon.post(prefix+'/migration/stage',headers=token,json=body).json()['duplicate'] is True
    assert anon.get(prefix+'/migration/staged',headers=token).status_code==401
    assert staff.get(prefix+'/migration/staged',headers=h('hitech')).status_code==403
    assert admin.get(prefix+'/migration/staged',headers=h('hitech')).json()['batches'][0]['candidates']==1
    review_payload={'batch_key':body['batch_key']}
    p=admin.post(prefix+'/migration/staged/preview',headers=h('hitech'),json=review_payload)
    assert p.status_code==200,p.text
    assert p.json()['ready']==1
    apply_payload={**review_payload,'preview_hash':p.json()['preview_hash'],'confirm':True}
    assert admin.post(prefix+'/migration/staged/apply',headers=h('hitech'),json=apply_payload).status_code==503
    assert db.read()==before
    monkeypatch.setenv('STAFF_SHEET_DIRECT_ENABLED','true')
    monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS','fixture-not-real')
    monkeypatch.setenv('STAFF_SHEET_ID','fixture-not-real')
    assert staff.post(prefix+'/migration/staged/apply',headers=h('hitech'),json=apply_payload).status_code==403
    assert admin.post(prefix+'/migration/staged/apply',headers=h('hitech'),json={**apply_payload,'confirm':False}).status_code==403
    applied=admin.post(prefix+'/migration/staged/apply',headers=h('hitech'),json=apply_payload)
    assert applied.status_code==200,applied.text
    assert applied.json()['imported_requests']==1
    after=db.read()
    assert after['members']==before['members']
    assert len(after['requests'])==len(before['requests'])+1
    assert anon.post(prefix+'/resolve',headers=token,json={'telegram_id':991,'server_id':'hitech'}).status_code==503


def test_actual_archive_middleware_immutable_receipt_and_scope(env,monkeypatch):
    import hashlib
    from app.staff.telegram_archive import canonical
    auth,db,admin,staff,stranger,pending,anon,owner,other,pending_user,root=env
    for name in ('STAFF_SHEET_DIRECT_ENABLED','STAFF_SHEET_READ_CREDENTIALS','STAFF_SHEET_ID','STAFF_TELEGRAM_BRIDGE_ENABLED',
                 'STAFF_TELEGRAM_BRIDGE_SECRET','STAFF_TELEGRAM_MIGRATION_ENABLED','STAFF_TELEGRAM_AUTOMATION_ENABLED',
                 'STAFF_ARCHIVE_ENCRYPTION_SECRET','STAFF_SHEET_ENCRYPTION_SECRET','STAFF_SHEET_CREDENTIAL_TRANSFER_ENABLED'):
        monkeypatch.delenv(name,raising=False)
    prefix='/api/personnel/telegram'; secret='fixture-migration-only-long-secret-not-real';token={'X-Staff-Bot-Secret':secret}
    archive_id='actual-site-fixture-archive'; rows=[
        {'id':1,'user':91,'nick':'Example','server':'HiTech','kind':'proof','status':'approved','created':'2026-10-01','files':json.dumps([{'kind':'photo','file':'private-fixture-file'}]),'description':'PC proof'},
        {'id':2,'user':93,'nick':'Example','server':'HiTech-Mobile','kind':'proof','status':'approved','created':'2026-10-02','files':'[]','description':'Another identity'},
        {'id':3,'user':999,'nick':'Unmapped','server':'HiTech','kind':'proof','status':'approved','created':'2026-10-03','files':'[]','description':'Unmapped proof'},
    ]
    manifest={'version':1,'source_sha256':hashlib.sha256(b'local-fixture-backup').hexdigest(),'tables':{'report':{'columns':list(rows[0]),'count':len(rows),'sha256':hashlib.sha256(b''.join(canonical(r)+b'\n' for r in rows)).hexdigest()}}}
    payload={'archive_id':archive_id,'manifest':manifest}
    assert anon.post(prefix+'/archive/begin',headers=token,json=payload).status_code==503
    assert anon.post(prefix+'/source/credential-transfer',headers=token,json={}).status_code==503
    assert anon.get(prefix+'/archive/status',headers=token).status_code==401
    assert anon.post(prefix+'/archive/history',headers=token,json={}).status_code==401
    monkeypatch.setenv('STAFF_TELEGRAM_MIGRATION_ENABLED','true')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_SECRET',secret)
    monkeypatch.setenv('STAFF_ARCHIVE_ENCRYPTION_SECRET','fixture-key-not-production-archive')
    assert anon.post(prefix+'/archive/begin',json=payload).status_code==401
    assert anon.post(prefix+'/source/credential-transfer',headers=token,json={}).status_code==503
    before=db.read()
    begin=anon.post(prefix+'/archive/begin',headers=token,json=payload);assert begin.status_code==200,begin.text
    chunk=anon.post(prefix+'/archive/chunk',headers=token,json={'archive_id':archive_id,'table':'report','offset':0,'rows':rows});assert chunk.status_code==200,chunk.text
    sealed=anon.post(prefix+'/archive/seal',headers=token,json={'archive_id':archive_id});assert sealed.status_code==200,sealed.text
    hsh=sealed.json()['manifest_sha256'];assert sealed.json()['attachment_refs_count']==1
    assert admin.get(prefix+'/archive/status',headers=h('hitech')).json()['archives'][0]['state']=='sealed'
    assert staff.get(prefix+'/archive/status',headers=h('hitech')).json()['archives']==[]
    accept={'archive_id':archive_id,'manifest_sha256':hsh,'confirm':True}
    assert anon.post(prefix+'/archive/accept',headers=token,json=accept).status_code==401
    assert staff.post(prefix+'/archive/accept',headers=h('hitech'),json=accept).status_code==403
    assert admin.post(prefix+'/archive/accept',headers=h('hitech'),json={**accept,'manifest_sha256':'0'*64}).status_code==409
    accepted=admin.post(prefix+'/archive/accept',headers=h('hitech'),json=accept);assert accepted.status_code==200,accepted.text
    receipt=anon.post(prefix+'/archive/receipt',headers=token,json={'archive_id':archive_id}).json()
    assert receipt['accepted'] and receipt['counts']=={'report':3}
    assert db.read()==before
    query={'archive_id':archive_id,'table':'report','order':'desc','limit':25}
    root_rows=admin.post(prefix+'/archive/history',headers=h('hitech'),json=query)
    assert [r['data']['id'] for r in root_rows.json()['rows']]==[3,2,1]
    assert 'private-fixture-file' not in root_rows.text
    assert staff.post(prefix+'/archive/history',headers=h('hitech'),json=query).json()['rows']==[]
    # Normal bridge remains unavailable until independently activated. Use only a local verified link fixture.
    assert anon.post(prefix+'/archive/read',headers=token,json={**query,'telegram_id':91,'server_id':'hitech'}).status_code==503
    monkeypatch.setenv('STAFF_SHEET_DIRECT_ENABLED','true');monkeypatch.setenv('STAFF_SHEET_READ_CREDENTIALS','fixture-not-real');monkeypatch.setenv('STAFF_SHEET_ID','fixture-not-real')
    monkeypatch.setenv('STAFF_TELEGRAM_BRIDGE_ENABLED','true')
    issued=staff.post(prefix+'/link/start',headers=h('hitech'),json={'notifications_enabled':False});assert issued.status_code==200,issued.text
    assert anon.post(prefix+'/link/consume',headers=token,json={'telegram_id':91,'code':issued.json()['code'],'server_id':'hitech'}).status_code==200
    mine=staff.post(prefix+'/archive/history',headers=h('hitech'),json=query);assert mine.status_code==200,mine.text
    assert [r['data']['id'] for r in mine.json()['rows']]==[1] and 'private-fixture-file' not in mine.text
    assert staff.post(prefix+'/archive/history',headers=h('hitech-mobile'),json=query).json()['rows']==[]
    assert staff.post(prefix+'/archive/history',headers=h('hitech'),json={**query,'server':'HiTech-Mobile'}).json()['rows']==[]
    monkeypatch.setenv('STAFF_TELEGRAM_MIGRATION_ENABLED','false')
    confirmed=anon.post(prefix+'/archive/receipt',headers=token,json={'archive_id':archive_id});assert confirmed.status_code==200,confirmed.text
    assert confirmed.json()['accepted'] and confirmed.json()['counts']=={'report':3}
    assert anon.post(prefix+'/archive/receipt',headers={'X-Staff-Bot-Secret':'invalid'},json={'archive_id':archive_id}).status_code==401
    assert anon.post(prefix+'/archive/begin',headers=token,json=payload).status_code==503
    assert anon.post(prefix+'/source/credential-transfer',headers=token,json={}).status_code==503
    assert db.read()==before
