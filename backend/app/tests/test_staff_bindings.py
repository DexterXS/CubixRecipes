"""Real local auth DB + middleware; never reads production users or Sheets."""
from base64 import b64encode
import json

from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from app.api.routes import create_app
from app.api.staff import router as staff_router
from app.auth.service import AuthService
from app.auth.permissions import ROOT_ADMIN_EMAIL
from app.auth.role_policy import claim, review, policy, save
from app.auth.database import UserRecord
from app.staff import store
from app.tests.test_staff import ROOT, sample


def test_binding_accounts_privacy_and_existing_server_rule(tmp_path, monkeypatch):
    url = f'sqlite:///{tmp_path}/users.db'
    secret = 'fixture-binding-account-secret'
    monkeypatch.setenv('DATABASE_URL', url)
    monkeypatch.setenv('AUTH_SESSION_SECRET', secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    auth = AuthService(url)
    root = auth.upsert_google_user({'sub': 'owner', 'email': ROOT_ADMIN_EMAIL, 'name': 'Owner'})
    staff = auth.upsert_google_user({'sub': 'person1', 'email': 'one@example.test', 'name': 'Sample Person', 'picture': 'private-avatar'})
    pending = auth.upsert_google_user({'sub': 'person2', 'email': 'two@example.test', 'name': 'Pending Person'})
    never = auth.upsert_google_user({'sub': 'person3', 'email': 'never@example.test', 'name': 'Never'})
    with auth._require_session_factory()() as db:
        claim(db, staff.id, 'Example', 'hitech')
        review(db, staff.id, True, 'helper')
        claim(db, pending.id, 'PendingNick', 'hitech-mobile')
        p = policy(db)
        p['roles']['helper'] = ['tab:staff', 'staff:request']
        save(db, p)
        db.get(UserRecord, never.id).last_login_at = None
        db.commit()
    app = create_app(config_path=str(tmp_path/'fixture.json'))
    app.include_router(staff_router)
    def client(user=None):
        c = TestClient(app, base_url='https://testserver')
        if user:
            cookie = TimestampSigner(secret).sign(b64encode(json.dumps({'user_id': user.id}).encode())).decode()
            c.cookies.set('session', cookie, domain='testserver.local', path='/')
        return c
    with client(root) as r, client(staff) as s, client() as anon:
        assert anon.get('/api/personnel/binding-accounts').status_code == 401
        assert s.get('/api/personnel/binding-accounts').status_code == 403
        response = r.get('/api/personnel/binding-accounts')
        assert response.status_code == 200 and 'no-store' in response.headers['cache-control']
        values = {a['email']:a for a in response.json()['accounts']}
        assert set(values) == {root.email, staff.email, pending.email}
        assert values[staff.email] == {'email': staff.email, 'name':'Sample Person','nickname':'Example','server':'hitech'}
        assert values[pending.email]['nickname'] is None and values[pending.email]['server'] is None
        assert all(set(a) == {'email','name','nickname','server'} for a in values.values())
    # Existing domain exact same-server duplicate rule, across servers allowed.
    state = store.default()
    store.apply_sync(state, sample(), ROOT, store.digest(sample()))
    store.bind(state, ROOT, {'member_id':'HiTech:example','email':staff.email,'manager':False})
    import pytest
    with pytest.raises(ValueError):
        store.bind(state, ROOT, {'member_id':'HiTech:manager','email':staff.email,'manager':False})
    with pytest.raises(store.Denied):
        store.bind(state, staff.as_dict(), {'member_id':'HiTech-Mobile:mobile','email':staff.email,'manager':False})
    store.bind(state, ROOT, {'member_id':'HiTech-Mobile:mobile','email':staff.email,'manager':False})
    assert state['members']['HiTech:example']['email'] == state['members']['HiTech-Mobile:mobile']['email']
    store.bind(state, ROOT, {'member_id':'HiTech:example','email':'','manager':False})
    assert state['members']['HiTech:example']['email'] == ''
    assert state['members']['HiTech-Mobile:mobile']['email'] == staff.email
