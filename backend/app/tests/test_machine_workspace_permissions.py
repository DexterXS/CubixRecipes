"""Machines are opt-in within the existing rank matrix, never a public endpoint."""
import json
from base64 import b64encode

from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner

from app.auth.permissions import ROOT_ADMIN_EMAIL, permission_for_request, required_tab, user_has_permission
from app.auth.ranks import ALL, DEFAULTS, RANKS, TABS, GROUPS, effective_permissions
from app.auth.role_policy import claim, policy, review, save
from app.auth.service import AuthService


def test_machine_grants_are_rank_editable_and_require_visible_tab():
    assert TABS['machines'] == 'Механизмы'
    assert 'machines:edit' in GROUPS['machines']
    assert {'tab:machines', 'machines:edit'} <= ALL
    for r in RANKS:
        granted = DEFAULTS[r]
        if r in {'admin', 'senior_admin', 'deputy_manager', 'manager'}:
            assert {'tab:machines', 'machines:edit'} <= granted
        else:
            assert not ({'tab:machines', 'machines:edit'} & granted)
    assert 'machines:edit' not in effective_permissions('admin', ['machines:edit'])
    assert 'machines:edit' not in effective_permissions('admin', ['tab:machines'])
    assert 'machines:edit' in effective_permissions('default', ['tab:machines', 'machines:edit'])
    assert permission_for_request('GET', '/api/machines') == 'tab:machines'
    assert permission_for_request('GET', '/api/machines/adapters') == 'tab:machines'
    for method, path in [('PATCH', '/api/machines'), ('POST', '/api/machines/preview')]:
        assert permission_for_request(method, path) == 'machines:edit'
        assert required_tab(path, 'machines:edit') == 'tab:machines'


def test_existing_configured_rank_does_not_inherit_new_grants(tmp_path):
    auth = AuthService(f'sqlite:///{tmp_path}/users.db')
    person = auth.upsert_google_user({'sub': 'legacy-admin', 'email': 'legacy@example.org'})
    with auth._require_session_factory()() as db:
        claim(db, person.id, 'LegacyAdmin', 'hitech')
        review(db, person.id, True, 'admin')
        p = policy(db)
        p['roles']['admin'] = ['tab:editor', 'recipes:edit']
        save(db, p)
    restarted = AuthService(f'sqlite:///{tmp_path}/users.db').get_user(person.id).as_dict()
    assert user_has_permission(restarted, 'recipes:edit')
    assert not user_has_permission(restarted, 'tab:machines')
    assert not user_has_permission(restarted, 'machines:edit')


def test_real_machine_route_honors_view_and_edit_grants(tmp_path, monkeypatch):
    from app.api.routes import create_app
    url = f'sqlite:///{tmp_path}/users.db'
    secret = 'fixture-machine-test-secret'
    monkeypatch.setenv('DATABASE_URL', url)
    monkeypatch.setenv('AUTH_SESSION_SECRET', secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    auth = AuthService(url)
    user = auth.upsert_google_user({'sub': 'viewer', 'email': 'viewer@example.org'})
    root = auth.upsert_google_user({'sub': 'owner', 'email': ROOT_ADMIN_EMAIL})
    with auth._require_session_factory()() as db:
        claim(db, user.id, 'TestMachineViewer', 'hitech')
        review(db, user.id, True, 'default')
    app = create_app(config_path=str(tmp_path/'fixture.json'))
    headers = {'X-Server-Id': 'hitech'}

    def client(person=None):
        c = TestClient(app, base_url='https://testserver')
        if person is not None:
            c.cookies.set('session', TimestampSigner(secret).sign(b64encode(json.dumps({'user_id': person.id}).encode())).decode(), domain='testserver.local', path='/')
        return c

    def grant(rights):
        with auth._require_session_factory()() as db:
            p = policy(db)
            p['roles']['default'] = rights
            save(db, p)

    with client() as anonymous, client(user) as view, client(root) as admin:
        assert anonymous.get('/api/machines', headers=headers).status_code == 401
        assert view.get('/api/machines', headers=headers).status_code == 403
        result = admin.get('/api/machines', headers=headers)
        assert result.status_code == 200, result.text
        assert {'templates', 'recipes', 'schemaVersion', 'revision'} <= result.json().keys()
        assert admin.patch('/api/machines', json={}).status_code == 400
        assert admin.post('/api/machines/preview', json={}).status_code == 400
        assert admin.patch('/api/machines', headers=headers, json={}).status_code == 422
        assert admin.get('/api/machines', headers={'X-Server-Id':'missing-server'}).status_code == 404
        grant(['tab:machines'])
        assert view.get('/api/machines', headers=headers).status_code == 200
        assert view.get('/api/machines/adapters', headers=headers).status_code == 200
        assert view.patch('/api/machines', headers=headers, json={}).status_code == 403
        assert view.post('/api/machines/preview', headers=headers, json={}).status_code == 403
        grant(['machines:edit'])
        assert view.get('/api/machines', headers=headers).status_code == 403
        assert view.patch('/api/machines', headers=headers, json={}).status_code == 403
        grant(['tab:machines', 'machines:edit'])
        assert view.patch('/api/machines', headers=headers, json={}).status_code == 422
