from unittest.mock import patch

from app.auth.service import AuthService


def test_cold_start_recovers_without_disclosing_database_error():
    with patch('app.auth.service.monotonic', return_value=10) as clock, patch(
        'app.auth.service.build_session_factory', side_effect=[ConnectionError('private-host'), object()]
    ) as connect:
        auth = AuthService('postgresql://example/db')
        assert auth.public_config()['auth_retryable']
        assert 'private-host' not in str(auth.public_config())
        auth.ensure_connected()
        assert connect.call_count == 1
        clock.return_value = 15
        auth.ensure_connected()
        auth.ensure_connected()
        assert connect.call_count == 2
        assert auth.is_configured
        assert not auth.public_config()['auth_retryable']


def test_missing_session_secret_blocks_retry():
    with patch('app.auth.service.build_session_factory', side_effect=ConnectionError) as connect:
        auth = AuthService('postgresql://example/db')
        auth.configuration_error = 'Missing session secret'
        auth.ensure_connected()
        assert not auth.public_config()['auth_retryable']
        assert not auth.is_configured
        assert connect.call_count == 1


def test_database_outage_keeps_signed_session(tmp_path, monkeypatch):
    from base64 import b64encode
    from fastapi.testclient import TestClient
    from itsdangerous import TimestampSigner
    from app.api.routes import create_app
    from app.auth.service import PublicUser

    monkeypatch.setenv('DATABASE_URL', f'sqlite:///{tmp_path}/users.db')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'test-secret')
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    client = TestClient(app, base_url='https://testserver')
    cookie = TimestampSigner('test-secret').sign(b64encode(b'{"user_id":1}'))
    client.cookies.set('session', cookie.decode(), domain='testserver.local', path='/')
    user = PublicUser(1, 'user@example.com', None, None, 'admin', False)
    with patch.object(AuthService, 'get_user', side_effect=[ConnectionError('private-host'), user]):
        response = client.get('/api/auth/me')
        assert response.status_code == 503
        assert 'private-host' not in response.text
        assert client.get('/api/auth/me').json()['authenticated']


def test_regular_redeploy_preserves_session_and_enforces_account_security(tmp_path, monkeypatch):
    """Use actual SQLite users and independent apps, not mocked auth decisions."""
    import json
    from base64 import b64encode
    from fastapi.testclient import TestClient
    from itsdangerous import TimestampSigner
    from app.api.routes import create_app
    from app.auth.access_control import AccessControlStore
    from app.auth.database import UserRecord, build_session_factory

    database_url = f'sqlite:///{tmp_path}/users.db'
    secret = 'fixture-stable-deployment-secret'
    monkeypatch.setenv('DATABASE_URL', database_url)
    monkeypatch.setenv('AUTH_SESSION_SECRET', secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    monkeypatch.setenv('AUTH_COOKIE_SECURE', 'true')
    monkeypatch.setenv('AUTH_COOKIE_SAMESITE', 'lax')
    auth = AuthService(database_url)
    user = auth.upsert_google_user({'sub': 'test-google-account', 'email': 'fixture@example.com'})
    from app.auth.role_policy import claim,review
    with auth._require_session_factory()() as db:
        claim(db,user.id,'FixtureNick','hitech');review(db,user.id,True,'default')
    # Fixture reproduces the signed cookie the real Google callback writes;
    # every authentication decision below uses the real middleware/database.
    raw_cookie = TimestampSigner(secret).sign(b64encode(json.dumps({
        'user_id': user.id, 'user_email': user.email,
    }).encode())).decode()

    def new_client():
        app = create_app(config_path=str(tmp_path/'cubixrecipes.config.json'))
        client = TestClient(app, base_url='https://testserver')
        client.cookies.set('session', raw_cookie, domain='testserver.local', path='/')
        return client

    with new_client() as first:
        me = first.get('/api/auth/me')
        assert me.status_code == 200 and me.json()['authenticated']
        assert me.headers['Cache-Control'] == 'no-store'
        assert first.get('/api/servers').status_code == 200
    # A separate app instance has no in-memory state from the first deployment.
    # It must accept the same original browser cookie and database account.
    with new_client() as second:
        assert second.get('/api/auth/me').json()['user']['id'] == user.id
        assert second.get('/api/servers').status_code == 200

        whitelist = AccessControlStore(tmp_path/'.cubixrecipes_admin'/'access_control.json')
        whitelist.save({'whitelist_enabled': True, 'whitelist_emails': ['elsewhere@example.com']})
        me = second.get('/api/auth/me').json()
        assert me['authenticated'] and not me['access_allowed']
        assert second.get('/api/servers').status_code == 403
        whitelist.save({'whitelist_enabled': False, 'whitelist_emails': []})

    # Rotation of the signing key must invalidate the old cookie.
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'fixture-new-secret')
    with new_client() as different_secret:
        assert not different_secret.get('/api/auth/me').json()['authenticated']
        assert different_secret.get('/api/servers').status_code == 401
    monkeypatch.setenv('AUTH_SESSION_SECRET', secret)

    # Deleting a user must invalidate their original signed cookie after restart.
    with build_session_factory(database_url)() as session:
        session.delete(session.get(UserRecord, user.id))
        session.commit()
    with new_client() as deleted_user:
        assert not deleted_user.get('/api/auth/me').json()['authenticated']
        assert deleted_user.get('/api/servers').status_code == 401


def test_cold_start_and_missing_configuration_are_not_logout(tmp_path, monkeypatch):
    from base64 import b64encode
    from fastapi.testclient import TestClient
    from itsdangerous import TimestampSigner
    from app.api.routes import create_app
    from app.auth.database import build_session_factory

    database_url = f'sqlite:///{tmp_path}/users.db'
    monkeypatch.setenv('DATABASE_URL', database_url)
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'stable-test-secret')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    auth = AuthService(database_url)
    user = auth.upsert_google_user({'sub': 'cold-account', 'email': 'cold@example.com'})
    from app.auth.role_policy import claim,review
    with auth._require_session_factory()() as db:
        claim(db,user.id,'FixtureNick','hitech');review(db,user.id,True,'default')
    cookie = TimestampSigner('stable-test-secret').sign(b64encode(
        ('{"user_id":%d}' % user.id).encode()
    )).decode()

    def client():
        instance = TestClient(create_app(config_path=str(tmp_path/'cubixrecipes.config.json')), base_url='https://testserver')
        instance.cookies.set('session', cookie, domain='testserver.local', path='/')
        return instance

    with patch('app.auth.service.monotonic',return_value=10) as clock, patch(
        'app.auth.service.build_session_factory',side_effect=[ConnectionError('private-host'),build_session_factory(database_url)]
    ):
        with client() as recovering:
            response = recovering.get('/api/auth/me')
            assert response.status_code == 503
            assert 'authenticated' not in response.json()
            assert response.json()['auth_retryable']
            assert 'private-host' not in response.text
            assert response.headers['Cache-Control'] == 'no-store'
            assert recovering.get('/api/servers').status_code == 503
            clock.return_value = 15
            # Protected retry itself restores the database connection.
            assert recovering.get('/api/servers').status_code == 200
            assert recovering.get('/api/auth/me').json()['authenticated']

    # Missing signing configuration cannot be treated as a confirmed logout.
    monkeypatch.setenv('AUTH_SESSION_SECRET', '')
    with client() as unconfigured:
        response = unconfigured.get('/api/auth/me')
        assert response.status_code == 503
        assert 'authenticated' not in response.json()
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'stable-test-secret')
    with client() as restored:
        assert restored.get('/api/auth/me').json()['authenticated']


def test_google_start_only_prompts_account_choice_when_explicit(tmp_path, monkeypatch):
    from urllib.parse import parse_qs, urlsplit
    from fastapi.testclient import TestClient
    from app.api.routes import create_app

    monkeypatch.setenv('DATABASE_URL', f'sqlite:///{tmp_path}/users.db')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'stable-test-secret')
    monkeypatch.setenv('GOOGLE_CLIENT_ID', 'fixture-client-id')
    monkeypatch.setenv('GOOGLE_CLIENT_SECRET', 'fixture-client-secret')
    app = create_app(config_path=str(tmp_path/'cubixrecipes.config.json'))
    with TestClient(app, base_url='https://testserver') as client:
        for query, expected in (('', None), ('?choose_account=false', None), ('?choose_account=true', ['select_account'])):
            redirect = client.get('/api/auth/google/start'+query, follow_redirects=False)
            assert redirect.status_code == 307
            params = parse_qs(urlsplit(redirect.headers['Location']).query)
            assert params.get('prompt') == expected
            assert params['scope'] == ['openid email profile']
            assert params['client_id'] == ['fixture-client-id']
            assert params['state']
