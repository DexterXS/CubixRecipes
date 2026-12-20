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
