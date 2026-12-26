from app.auth.service import AuthService
from app.auth.permissions import user_has_permission,permission_for_request,required_tab
from app.auth.role_policy import claim,review,policy,save
from app.auth.ranks import RANKS
import pytest

def make_auth(tmp_path):return AuthService(f'sqlite:///{tmp_path}/users.db')
def create(auth,sub):return auth.upsert_google_user({'sub':sub,'email':sub+'@example.com'})

def test_claim_requires_manual_verification_and_unique_nick(tmp_path):
    a=make_auth(tmp_path);u=create(a,'first');v=create(a,'second')
    assert u.identity['status']=='pending' and not u.permissions
    with a._require_session_factory()() as db:
        claim(db,u.id,'Player1','hitech');assert not a.get_user(u.id).permissions
        review(db,u.id,True,'helper');assert a.get_user(u.id).role=='helper'
        claim(db,v.id,'player1','hitech')
        with pytest.raises(ValueError):review(db,v.id,True,'senior_admin')
    assert not a.get_user(v.id).permissions
    with a._require_session_factory()() as db:
        claim(db,v.id,'Player1','hitech-mobile');review(db,v.id,True,'default')
    assert a.get_user(v.id).identity['status']=='verified'

def test_policy_scope_revision_root_and_redeploy(tmp_path):
    a=make_auth(tmp_path);u=create(a,'first')
    with a._require_session_factory()() as db:
        claim(db,u.id,'Foo','hitech');review(db,u.id,True,'default')
        p=policy(db);assert len(p['ranks'])==10 and set(p['roles'])==set(RANKS)
        p['roles']['default']=['tab:commands','templates:create','commands:edit']
        new=save(db,p)
        assert new['revision']==1
        with pytest.raises(RuntimeError):save(db,p)
        new['roles']['default'].append('roles:manage')
        with pytest.raises(ValueError):save(db,new)
    current=make_auth(tmp_path).get_user(u.id).as_dict()
    assert user_has_permission(current,'commands:edit')
    assert not user_has_permission(current,'templates:create') # corresponding tabs hidden
    assert not user_has_permission(current,'roles:manage')
    assert not user_has_permission(current,'tab:staff')
    with a._require_session_factory()() as db:
        p=policy(db);p['roles']['default']=['tab:commands'];save(db,p)
    assert not user_has_permission(a.get_user(u.id).as_dict(),'commands:edit')
    assert user_has_permission(a.get_user(u.id).as_dict(),'tab:commands')

def test_route_mappings():
    assert permission_for_request('GET','/api/command-reference')=='tab:commands'
    assert permission_for_request('PATCH','/api/command-reference')=='commands:edit'
    assert required_tab('/api/command-reference','commands:edit')=='tab:commands'
    assert permission_for_request('PUT','/api/admin/auction-planner')=='auctions:edit'
    assert permission_for_request('POST','/api/admin/item-intelligence/bootstrap')=='roles:manage'
    assert permission_for_request('POST','/api/item-intelligence/bootstrap-from-production')=='resources:edit'
    assert permission_for_request('POST','/api/unknown')=='roles:manage'
    assert permission_for_request('GET','/api/personnel')=='tab:staff'

def test_real_api_pending_and_policy_revocation(tmp_path,monkeypatch):
    from app.api.routes import create_app
    from fastapi.testclient import TestClient
    from itsdangerous import TimestampSigner
    from base64 import b64encode
    import json
    from app.auth.permissions import ROOT_ADMIN_EMAIL
    url=f'sqlite:///{tmp_path}/users.db'
    monkeypatch.setenv('DATABASE_URL',url);monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-test-secret')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    a=AuthService(url);u=create(a,'player');root=a.upsert_google_user({'sub':'owner','email':ROOT_ADMIN_EMAIL})
    app=create_app(config_path=str(tmp_path/'fixture.json'))
    def client(user):
        c=TestClient(app,base_url='https://testserver')
        c.cookies.set('session',TimestampSigner('fixture-test-secret').sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    with client(u) as p,client(root) as r:
        assert r.put('/api/admin/access',json={'whitelist_enabled':True,'whitelist_emails':[]}).status_code==200
        assert p.get('/api/servers').status_code==403
        assert p.post('/api/auth/identity',json={'nickname':'TestPlayer','server':'hitech','role':'manager'}).status_code==200
        assert p.put('/api/admin/rank-policy',json={}).status_code==403
        assert p.post(f'/api/admin/users/{u.id}/identity',json={'approve':True,'role':'manager'}).status_code==403
        assert r.post(f'/api/admin/users/{u.id}/identity',json={'approve':True,'role':'default','admit':True}).status_code==200
        assert p.get('/api/servers').status_code==200
        assert p.get('/api/personnel').status_code==403
        original=r.get('/api/admin/rank-policy').json()
        original['roles']['default']=['tab:commands']
        assert r.put('/api/admin/rank-policy',json=original).status_code==200
        assert p.patch('/api/command-reference',json={}).status_code==403
        assert p.get('/api/admin/auction-planner').status_code==403
        assert p.put('/api/admin/auction-planner',json={}).status_code==403
        assert p.get('/api/admin/users').status_code==403
