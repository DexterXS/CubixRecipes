"""Global email linkage without combining server-specific employment and permission state."""
import copy
from base64 import b64encode
import json
import pytest
from app.staff import store
from app.tests.test_staff import ROOT, MEMBER, OTHER, sample

PC='HiTech:example'
MOBILE='HiTech-Mobile:example'
OWNER=MEMBER['email']


def matching_snapshot():
    p=sample()
    p['roster'][-1][2]='eXaMpLe'
    return p


def matching():
    s=store.default();d=matching_snapshot()
    store.apply_sync(s,d,ROOT,store.digest(d))
    return s


def by_id(view, mid):
    return next(m for m in view['members'] if m['id']==mid)


def claim(email, server, nick='Example'):
    return {'email':email,'nickname':nick,'server':server}


def bind(s,mid,email=OWNER,manager=False,**kw):
    store.bind(s,ROOT,{'member_id':mid,'email':email,'manager':manager,**kw})


def test_legacy_one_sided_is_shared_without_write_or_merge():
    s=matching()
    s['members'][MOBILE]['email']=OWNER # old production layout
    before=copy.deepcopy(s)
    root=store.view(s,ROOT)
    assert by_id(root,PC)['binding_source']=='shared'
    assert by_id(root,PC)['email']==OWNER
    assert by_id(root,PC)['binding_peers']==['HiTech-Mobile']
    assert by_id(root,MOBILE)['binding_source']=='explicit'
    own=store.view(s,MEMBER)
    assert set(own['own'])=={PC,MOBILE}
    assert [by_id(own,m)['role'] for m in [PC,MOBILE]]==['Хелпер','Модератор']
    assert [by_id(own,m)['balance'] for m in [PC,MOBILE]]==[7,3]
    assert all('email' not in m and 'binding_conflict' not in m for m in own['members'])
    assert store.scope(s,OTHER)==([],set())
    assert s==before
    store.add_request(s,MEMBER,{'member_id':PC,'kind':'weekly','description':'PC report'})
    assert next(iter(s['requests'].values()))['member_id']==PC


def test_new_link_transfer_and_unlink_are_global_with_separate_manager_grants():
    s=matching()
    for mid in [PC,MOBILE]:
        s['members'][mid]['role']=s['members'][mid]['source_role']='Админ'
    bind(s,PC,manager=True)
    assert store.scope(s,MEMBER)==([PC,MOBILE],{'HiTech'})
    assert s['members'][MOBILE]['email']=='' and not s['members'][MOBILE]['manager']
    bind(s,MOBILE,manager=True)
    assert store.scope(s,MEMBER)==([PC,MOBILE],{'HiTech','HiTech-Mobile'})
    bind(s,PC,email=OTHER['email'],manager=False)
    assert store.scope(s,MEMBER)==([],set())
    assert store.scope(s,OTHER)==([PC,MOBILE],set())
    bind(s,MOBILE,email='')
    assert not store.scope(s,OTHER)[0]
    assert not store.scope(s,MEMBER)[0]
    assert all(not s['members'][m]['email'] for m in [PC,MOBILE])
    assert 'example' in s['unlinked_nicks']
    bind(s,PC)
    assert set(store.scope(s,MEMBER)[0])=={PC,MOBILE}


def test_verified_management_is_server_local_and_live_permission_checked():
    s=matching()
    for mid in [PC,MOBILE]:
        s['members'][mid]['role']=s['members'][mid]['source_role']='Админ'
    owner={**MEMBER,'identity':{'status':'verified','server':'hitech-mobile','nickname':'Example'},
           '_staff_verified_identities':[claim(OWNER,'hitech-mobile')],
           'permissions':['tab:staff','staff:manage','staff:request','staff:review']}
    assert store.scope(s,owner)==([MOBILE],{'HiTech-Mobile'})
    bind(s,PC)
    assert set(store.scope(s,owner)[0])=={PC,MOBILE}
    assert store.scope(s,owner)[1]=={'HiTech-Mobile'}
    assert store.scope(s,{**owner,'permissions':['tab:staff','staff:request']})[1]==set()
    store.add_request(s,owner,{'member_id':MOBILE,'kind':'weekly','description':'Own report'})
    request_id=next(iter(s['requests']))
    with pytest.raises(store.Denied):
        store.review_request(s,owner,{'id':request_id,'status':'approved','reason':'Self'})
    assert s['requests'][request_id]['status']=='pending'


def test_verified_identity_conflicts_are_not_inferred_but_local_prior_rights_survive():
    s=matching()
    s['members'][MOBILE]['email']=OWNER
    claims=[claim(OWNER,'hitech-mobile'),claim(OTHER['email'],'hitech')]
    owner={**MEMBER,'_staff_verified_identities':claims}
    other={**OTHER,'_staff_verified_identities':claims,'identity':{'status':'verified','server':'hitech','nickname':'Example'}}
    root={**ROOT,'_staff_verified_identities':claims}
    assert store.scope(s,owner)[0]==[MOBILE]
    assert store.scope(s,other)[0]==[PC]
    assert by_id(store.view(s,root),PC)['binding_conflict']
    before=copy.deepcopy(s)
    with pytest.raises(ValueError):
        store.bind(s,root,{'member_id':PC,'email':OWNER,'manager':False})
    assert s==before
    # Owner must explicitly review local conflict, never rewrite the other dossier.
    store.bind(s,root,{'member_id':PC,'email':OTHER['email'],'manager':False,'resolve_locally':True})
    assert s['members'][MOBILE]['email']==OWNER
    assert s['members'][PC]['email']==OTHER['email']
    assert by_id(store.view(s,root),PC)['binding_conflict']


def test_two_legacy_explicit_owners_not_merged_and_local_resolution_is_explicit():
    s=matching()
    s['members'][PC]['email']=OWNER
    s['members'][MOBILE]['email']=OTHER['email']
    before=copy.deepcopy(s)
    assert store.scope(s,MEMBER)[0]==[PC] and store.scope(s,OTHER)[0]==[MOBILE]
    assert by_id(store.view(s,ROOT),MOBILE)['binding_conflict']
    with pytest.raises(ValueError):bind(s,MOBILE)
    assert s==before
    bind(s,MOBILE,resolve_locally=True)
    assert set(store.scope(s,MEMBER)[0])=={PC,MOBILE}
    assert not by_id(store.view(s,ROOT),MOBILE)['binding_conflict']


def test_email_taken_by_other_same_server_nick_blocks_inference_and_new_global_binding():
    s=matching()
    s['members'][MOBILE]['email']=OWNER
    s['members']['HiTech:manager']['email']=OWNER
    assert store.scope(s,MEMBER)[0]==['HiTech:manager',MOBILE]
    assert by_id(store.view(s,ROOT),PC)['binding_conflict']
    before=copy.deepcopy(s)
    with pytest.raises(ValueError):bind(s,PC)
    assert s==before
    # New global bind cannot be saved if account already occupies another nick on a peer server.
    s=matching()
    s['members']['HiTech:manager']['email']=OWNER
    with pytest.raises(ValueError):bind(s,MOBILE)
    assert not s['members'][MOBILE]['email']


def test_pending_claim_does_not_grant_and_verified_fallback_remains_server_specific():
    s=matching()
    pending={**MEMBER,'identity':{'status':'pending','nickname':'Example','server':'hitech'}}
    verified={**pending,'identity':{**pending['identity'],'status':'verified'}}
    assert store.scope(s,pending)==([],set())
    assert store.scope(s,verified)[0]==[PC]
    bind(s,PC,email='')
    assert store.scope(s,verified)==([],set())
    bind(s,MOBILE)
    assert set(store.scope(s,verified)[0])=={PC,MOBILE}


def test_sync_added_profile_and_archived_or_reappearing_match():
    s=store.default();p=sample()
    store.apply_sync(s,p,ROOT,store.digest(p))
    bind(s,PC)
    p=matching_snapshot()
    store.apply_sync(s,p,ROOT,store.digest(p))
    assert set(store.scope(s,MEMBER)[0])=={PC,MOBILE}
    assert s['members']['HiTech-Mobile:mobile']['active'] is False
    bind(s,PC,email='')
    store.apply_sync(s,p,ROOT,store.digest(p))
    assert not store.scope(s,MEMBER)[0] and 'example' in s['unlinked_nicks']


def test_real_api_auth_and_conflict_projection(tmp_path,monkeypatch):
    from app.api.routes import create_app
    from app.api.staff import router
    from app.auth.service import AuthService
    from app.auth.permissions import ROOT_ADMIN_EMAIL
    from app.auth.role_policy import claim as claim_identity,review,policy,save
    from app.staff import source,writer
    from fastapi.testclient import TestClient
    from itsdangerous import TimestampSigner
    monkeypatch.setattr(source,'configured',lambda:False)
    monkeypatch.setattr(writer,'ready',lambda:False)
    url=f'sqlite:///{tmp_path}/users.db';secret='fixture-global-bindings'
    monkeypatch.setenv('DATABASE_URL',url);monkeypatch.setenv('AUTH_SESSION_SECRET',secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    auth=AuthService(url)
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    owner=auth.upsert_google_user({'sub':'one','email':OWNER})
    other=auth.upsert_google_user({'sub':'two','email':OTHER['email']})
    with auth._require_session_factory()() as db:
        claim_identity(db,owner.id,'Example','hitech-mobile');review(db,owner.id,True,'helper')
        claim_identity(db,other.id,'Example','hitech')
        p=policy(db);p['roles']['helper']=['tab:staff','staff:request'];save(db,p)
    db=store.Store(tmp_path/'.cubixrecipes_admin'/'personnel.sqlite3')
    def seed(s):
        d=matching_snapshot();store.apply_sync(s,d,ROOT,store.digest(d))
        s['members'][MOBILE]['email']=OWNER # legacy
    db.change(0,seed)
    app=create_app(config_path=str(tmp_path/'config.json'));app.include_router(router)
    def client(user=None):
        c=TestClient(app,base_url='https://testserver')
        if user:c.cookies.set('session',TimestampSigner(secret).sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    h={'X-Server-Id':'hitech'}
    def edit(c,member,email,**extra):return c.post('/api/personnel/change',headers=h,json={'revision':db.read()['revision'],'op':'bind','value':{'member_id':member,'email':email,'manager':False,**extra}})
    base=db.read()
    with client(root) as admin,client(owner) as staff,client(other) as stranger,client() as anon:
        assert anon.get('/api/personnel',headers=h).status_code==401
        assert stranger.get('/api/personnel',headers=h).status_code==403 # unverified
        assert by_id(admin.get('/api/personnel',headers=h).json(),PC)['email']==OWNER
        projection=staff.get('/api/personnel',headers=h).json()
        assert set(projection['own'])=={PC,MOBILE}
        assert by_id(projection,PC)['roster_group']==by_id(projection,MOBILE)['roster_group']=='nick:example'
        assert db.read()==base
        assert edit(staff,PC,OWNER).status_code==403 and db.read()==base
        with auth._require_session_factory()() as authdb:review(authdb,other.id,True,'helper')
        v=admin.get('/api/personnel',headers=h).json()
        assert by_id(v,PC)['binding_conflict']
        assert by_id(v,PC)['roster_group']!=by_id(v,MOBILE)['roster_group']
        own=staff.get('/api/personnel',headers=h).json()
        assert own['own']==[MOBILE]
        assert by_id(own,MOBILE)['roster_group']=='nick:example'
        assert stranger.get('/api/personnel',headers=h).json()['own']==[PC]
        assert edit(admin,PC,OWNER).status_code==422 and db.read()==base
        assert edit(admin,PC,OTHER['email'],resolve_locally=True).status_code==200
        assert db.read()['members'][MOBILE]['email']==OWNER


def test_roster_visual_groups_casefold_conflicts_and_scope_without_mutating():
    s=matching()
    s['members'][PC]['email']=OWNER
    s['members'][PC]['warnings']=1
    s['members'][MOBILE]['warnings']=0
    before=copy.deepcopy(s)
    root=store.view(s,ROOT)
    own=store.view(s,MEMBER)
    assert by_id(root,PC)['roster_group']==by_id(root,MOBILE)['roster_group']=='nick:example'
    assert by_id(own,PC)['roster_group']==by_id(own,MOBILE)['roster_group']
    assert [by_id(own,m)['warnings'] for m in (PC,MOBILE)]==[1,0]
    assert [by_id(own,m)['balance'] for m in (PC,MOBILE)]==[7,3]
    assert all('email' not in m for m in own['members'])
    assert s==before
    s['members'][MOBILE]['email']=OTHER['email']
    root=store.view(s,ROOT)
    assert by_id(root,PC)['roster_group']!=by_id(root,MOBILE)['roster_group']
    assert by_id(root,PC)['binding_conflict']
    # Single visible profile never exposes a hidden peer's conflict.
    own=store.view(s,MEMBER)
    assert [m['id'] for m in own['members']]==[PC]
    assert own['members'][0]['roster_group']=='nick:example'
    assert 'binding_conflict' not in own['members'][0]
    assert not store.view(s,{'email':'outsider@example.invalid'})['members']


def test_conflicted_visible_roster_uses_opaque_separation_without_private_binding_fields():
    s=matching()
    s['members'][PC]['email']=OTHER['email']
    s['members'][MOBILE]['email']=OWNER
    s['members']['HiTech:manager']['email']=OWNER
    s['members']['HiTech:manager']['manager']=True
    before=copy.deepcopy(s)
    projection=store.view(s,MEMBER)
    assert projection['managed_servers']==['HiTech']
    assert PC not in projection['own'] and MOBILE in projection['own']
    assert by_id(projection,PC)['roster_group']!=by_id(projection,MOBILE)['roster_group']
    assert 'email' not in by_id(projection,MOBILE)
    assert all('binding_conflict' not in item and 'binding_peers' not in item for item in projection['members'])
    assert s==before
