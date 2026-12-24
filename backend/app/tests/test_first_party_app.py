from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import first_party_app as trial

BACKEND = 'https://backend.example.test'
FRONTEND = 'https://frontend.example.test'
ASSET = '/assets/index-ABCDEFGH.js'


@pytest.fixture
def origins(monkeypatch):
    monkeypatch.setenv('APP_PUBLIC_URL', BACKEND)
    monkeypatch.setenv('FRONTEND_PUBLIC_URL', FRONTEND)
    monkeypatch.delenv('GOOGLE_REDIRECT_URI', raising=False)


def proxy_app():
    app = FastAPI()
    app.include_router(trial.make_first_party_app_router(lambda req: str(req.base_url).rstrip('/')))
    return app


def mock_requests(monkeypatch, fn):
    actual_client = httpx.AsyncClient

    def fake_client(**kwargs):
        assert kwargs['follow_redirects'] is False
        return actual_client(transport=httpx.MockTransport(fn), **kwargs)

    monkeypatch.setattr(trial.httpx, 'AsyncClient', fake_client)


def test_proxy_only_known_static_files_and_does_not_forward_secrets(origins, monkeypatch):
    paths = []

    def serve(request):
        assert request.method == 'GET'
        assert request.url.host == 'frontend.example.test'
        assert not request.url.query
        assert 'cookie' not in request.headers
        assert 'authorization' not in request.headers
        assert 'x-server-id' not in request.headers
        paths.append(request.url.path)
        types = {
            '/': 'text/html',
            ASSET: 'application/javascript',
            '/version.json': 'application/json',
            '/itempanel.csv': 'text/csv',
            '/itempanel-atlas.json': 'application/json',
            '/itempanel-atlas.png': 'image/png',
        }
        return httpx.Response(200, content=b'static', headers={
            'Content-Type': types[request.url.path],
            'Set-Cookie': 'upstream=must-not-leak',
            'Location': 'https://elsewhere.test/',
            'X-Upstream-Private': 'must-not-leak',
        })

    mock_requests(monkeypatch, serve)
    with TestClient(proxy_app(), base_url=BACKEND) as client:
        for path in ['/app/?workspace=bestiary&token=test', ASSET, '/version.json', '/itempanel.csv',
                     '/itempanel-atlas.json', '/itempanel-atlas.png']:
            response = client.get(path, headers={
                'Authorization': 'Bearer testing', 'Cookie': 'session=testing', 'X-Server-Id': 'private'
            })
            assert response.content == b'static'
            assert 'Set-Cookie' not in response.headers
            assert 'Location' not in response.headers
            assert 'X-Upstream-Private' not in response.headers
            assert response.headers['x-content-type-options'] == 'nosniff'
            if path.startswith('/app/') or path == '/version.json':
                assert response.headers['cache-control'] == 'no-store'
            else:
                assert response.headers['cache-control'].startswith('private')
    assert paths == ['/', ASSET, '/version.json', '/itempanel.csv', '/itempanel-atlas.json', '/itempanel-atlas.png']


def test_reject_untrusted_paths_hosts_and_configuration(origins, monkeypatch):
    def should_not_call(request):
        pytest.fail(f'unexpected upstream URL: {request.url}')

    mock_requests(monkeypatch, should_not_call)
    app = proxy_app()
    with TestClient(app, base_url=BACKEND) as client:
        for path in ['/assets/unhashed.js', '/assets/a-ABCDEFGH.html', '/assets/a..-ABCDEFGH.js',
                     '/assets/a-ABCDEFGH.js/extra', '/assets/%2e%2e%2fapi%2fauth%2fme',
                     '/atlas-cache-sw.js', '/api/any', '/random.html']:
            assert client.get(path).status_code == 404, path
        assert client.post('/app/').status_code == 405
    with TestClient(app, base_url='https://alternate.example.test') as alternate:
        assert alternate.get('/app/').status_code == 404
    for bad in ['http://frontend.example.test', 'https://user@frontend.example.test',
                FRONTEND + '/path', FRONTEND + '?next=abc', FRONTEND + '#',
                FRONTEND + ':8443', BACKEND]:
        monkeypatch.setenv('FRONTEND_PUBLIC_URL', bad)
        assert not trial.configured_trial_origins()
        with TestClient(app, base_url=BACKEND) as client:
            assert client.get('/app/').status_code == 404
    monkeypatch.setenv('FRONTEND_PUBLIC_URL', FRONTEND)
    monkeypatch.setenv('GOOGLE_REDIRECT_URI', 'https://alternate.example.test/api/auth/google/callback')
    assert not trial.configured_trial_origins()


@pytest.mark.parametrize('upstream_status,upstream_type,outcome', [
    (301, 'text/html', 502), (302, 'application/javascript', 502),
    (404, 'text/html', 404), (503, 'text/html', 502),
    (200, 'text/html', 502),  # SPA fallback may not be executed as JS.
])
def test_proxy_does_not_follow_redirects_or_relay_wrong_types(origins, monkeypatch, upstream_status, upstream_type, outcome):
    calls = []

    def serve(request):
        calls.append(str(request.url))
        return httpx.Response(upstream_status, content=b'data', headers={
            'Content-Type': upstream_type, 'Location': 'https://other.invalid/private'
        })

    mock_requests(monkeypatch, serve)
    with TestClient(proxy_app(), base_url=BACKEND) as client:
        response = client.get(ASSET, follow_redirects=False)
        assert response.status_code == outcome
        assert 'Location' not in response.headers
        assert calls == [FRONTEND + ASSET]


def test_proxy_rejects_oversize_response(origins, monkeypatch):
    monkeypatch.setattr(trial, 'MAX_BODY_BYTES', 4)
    mock_requests(monkeypatch, lambda req: httpx.Response(
        200, content=b'12345', headers={'Content-Type': 'application/javascript'}
    ))
    with TestClient(proxy_app(), base_url=BACKEND) as client:
        assert client.get(ASSET).status_code == 502


@pytest.fixture
def full_app(origins, tmp_path, monkeypatch):
    from app.api.routes import create_app

    monkeypatch.setenv('DATABASE_URL', f'sqlite:///{tmp_path}/users.db')
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR', str(tmp_path))
    monkeypatch.setenv('AUTH_SESSION_SECRET', 'trial-test-secret')
    monkeypatch.setenv('GOOGLE_CLIENT_ID', 'fixture-client-id')
    monkeypatch.setenv('GOOGLE_CLIENT_SECRET', 'fixture-client-secret')
    monkeypatch.setenv('AUTH_COOKIE_SECURE', 'true')
    monkeypatch.setenv('AUTH_COOKIE_SAMESITE', 'none')
    return create_app(config_path=str(tmp_path/'cubixrecipes.config.json'))


def start(client, trial_flow=True):
    query = '?return_app=true' if trial_flow else ''
    response = client.get('/api/auth/google/start'+query, follow_redirects=False)
    assert response.status_code == 307
    params = parse_qs(urlsplit(response.headers['Location']).query)
    assert params['redirect_uri'] == [BACKEND + '/api/auth/google/callback']
    assert bool(trial.is_trial_state(params['state'][0])) == trial_flow
    if trial_flow:
        attributes = response.headers['Set-Cookie'].lower()
        assert 'samesite=lax' in attributes and 'httponly' in attributes and 'secure' in attributes
    return params['state'][0]


def mock_google(monkeypatch):
    from app.api.routes import GOOGLE_TOKEN_URL, GOOGLE_USERINFO_URL
    actual_client = httpx.AsyncClient

    def transport(request):
        if str(request.url) == GOOGLE_TOKEN_URL:
            assert request.method == 'POST'
            params = parse_qs(request.content.decode())
            assert params['redirect_uri'] == [BACKEND + '/api/auth/google/callback']
            return httpx.Response(200, json={'access_token': 'fixture-google-token'})
        if str(request.url) == GOOGLE_USERINFO_URL:
            return httpx.Response(200, json={'sub': 'fixture-google-user',
                                            'email': 'fixture@example.com', 'email_verified': True})
        pytest.fail('unexpected external request')
    monkeypatch.setattr(httpx, 'AsyncClient', lambda **kwargs: actual_client(transport=httpx.MockTransport(transport), **kwargs))


def test_trial_oauth_existing_callback_and_session_no_api_bypass(full_app, monkeypatch):
    mock_google(monkeypatch)
    with TestClient(full_app, base_url=BACKEND) as client:
        assert client.get('/api/servers').status_code == 401
        state = start(client)
        response = client.get('/api/auth/google/callback', params={
            'state': state, 'code': 'code', 'return_to': 'https://evil.test'
        }, follow_redirects=False)
        assert response.status_code == 307
        assert response.headers['Location'] == BACKEND + '/app/'
        me = client.get('/api/auth/me')
        assert me.json()['authenticated']
        assert client.get('/api/servers').status_code == 200
        assert client.post('/api/auth/logout').status_code == 200
        assert client.get('/api/servers').status_code == 401

    with TestClient(full_app, base_url=BACKEND) as legacy:
        state = start(legacy, False)
        response = legacy.get('/api/auth/google/callback', params={
            'state': state, 'code': 'code', 'return_app': 'true'
        }, follow_redirects=False)
        assert response.headers['Location'] == FRONTEND
        assert legacy.get('/api/auth/me').json()['authenticated']


def test_trial_callback_rejects_missing_mismatched_tampered_and_expired_state(full_app, monkeypatch):
    with TestClient(full_app, base_url=BACKEND) as client:
        state = start(client)
        with TestClient(full_app, base_url=BACKEND) as no_cookie:
            assert no_cookie.get('/api/auth/google/callback', params={'state': state, 'code': 'code'},
                                 follow_redirects=False).status_code == 400
            assert not no_cookie.get('/api/auth/me').json()['authenticated']
        tampered = state[:-1] + ('a' if state[-1] != 'a' else 'b')
        assert client.get('/api/auth/google/callback', params={'state': tampered, 'code': 'code'},
                          follow_redirects=False).status_code == 400
        second = start(client)
        assert second != state
        assert client.get('/api/auth/google/callback', params={'state': state, 'code': 'code'},
                          follow_redirects=False).status_code == 400
        monkeypatch.setattr(trial, 'time', lambda: int(second.split(':')[1]) + 601)
        assert client.get('/api/auth/google/callback', params={'state': second, 'code': 'code'},
                          follow_redirects=False).status_code == 400
    with TestClient(full_app, base_url='https://alternate.example.test') as alternate:
        assert alternate.get('/api/auth/google/start?return_app=true', follow_redirects=False).status_code == 400


def test_frontend_oauth_handoff_browser_bound_and_one_use(full_app, monkeypatch):
    from app.auth import frontend_session as flow
    mock_google(monkeypatch)
    proxy_headers = {flow.PROXY_HEADER: FRONTEND}
    with TestClient(full_app, base_url=FRONTEND, headers=proxy_headers) as browser, TestClient(full_app, base_url=BACKEND) as callback:
        # The old registered callback stays on the backend, but its cookies are not used by the browser app.
        response = browser.get('/api/auth/google/start?return_front=true', follow_redirects=False)
        assert response.status_code == 307
        state = parse_qs(urlsplit(response.headers['Location']).query)['state'][0]
        assert flow.is_front_state(state)
        assert parse_qs(urlsplit(response.headers['Location']).query)['redirect_uri']==[BACKEND+'/api/auth/google/callback']
        assert 'samesite=lax' in response.headers['set-cookie'].lower()
        assert 'httponly' in response.headers['set-cookie'].lower()
        response = callback.get('/api/auth/google/callback', params={'state':state,'code':'test','return_to':'https://evil.test'}, follow_redirects=False)
        assert response.status_code == 307
        destination = urlsplit(response.headers['location'])
        assert destination.netloc == 'frontend.example.test'
        assert destination.path == '/api/auth/google/finish'
        path = destination.path+'?'+destination.query
        assert not callback.get('/api/auth/me').json()['authenticated']
        with TestClient(full_app,base_url=FRONTEND,headers=proxy_headers) as attacker:
            assert attacker.get(path,follow_redirects=False).status_code==400
        # Backend host or a proxy with no original browser state cannot consume it.
        assert callback.get(path,follow_redirects=False).status_code==400
        response = browser.get(path,follow_redirects=False)
        assert response.status_code==307 and response.headers['location']==FRONTEND+'/'
        cookie=next(x for x in response.headers.get_list('set-cookie') if x.startswith('session='))
        assert 'samesite=lax' in cookie.lower() and 'httponly' in cookie.lower() and 'secure' in cookie.lower()
        assert browser.get('/api/auth/me').json()['authenticated']
        assert browser.get('/api/servers').status_code==200
        # Replay with even the copied original state is refused.
        browser.cookies.set(flow.COOKIE,state,domain='frontend.example.test',path=flow.COOKIE_PATH)
        assert browser.get(path,follow_redirects=False).status_code==400
        assert browser.post('/api/auth/logout',headers={'Origin':'https://evil.test'}).status_code==403
        assert browser.get('/api/auth/me').json()['authenticated']
        assert browser.post('/api/auth/logout',headers={'Origin':FRONTEND}).status_code==200
        assert browser.get('/api/servers').status_code==401


def test_frontend_login_persists_across_deploy_and_rejects_expired_ticket(full_app, monkeypatch, tmp_path):
    from app.auth import frontend_session as flow
    from app.api.routes import create_app
    mock_google(monkeypatch)
    headers={flow.PROXY_HEADER:FRONTEND}
    with TestClient(full_app,base_url=FRONTEND,headers=headers) as browser, TestClient(full_app,base_url=BACKEND) as callback:
        def new_login():
            start=browser.get('/api/auth/google/start?return_front=true',follow_redirects=False)
            state=parse_qs(urlsplit(start.headers['location']).query)['state'][0]
            callback_response=callback.get('/api/auth/google/callback',params={'state':state,'code':'code'},follow_redirects=False)
            url=urlsplit(callback_response.headers['location'])
            return state,url.path+'?'+url.query
        state,path=new_login()
        # Independent application instance, same database and signing secret.
        rebuilt=create_app(config_path=str(tmp_path/'cubixrecipes.config.json'))
        with TestClient(rebuilt,base_url=FRONTEND,headers=headers) as after:
            after.cookies.set(flow.COOKIE,state,domain='frontend.example.test',path=flow.COOKIE_PATH)
            assert after.get(path,follow_redirects=False).status_code==307
            assert after.get('/api/auth/me').json()['authenticated']
            raw_cookie=after.cookies.get('session')
        again=create_app(config_path=str(tmp_path/'cubixrecipes.config.json'))
        with TestClient(again,base_url=FRONTEND,headers=headers) as deployed:
            deployed.cookies.set('session',raw_cookie,domain='frontend.example.test',path='/')
            assert deployed.get('/api/auth/me').json()['authenticated']
            assert deployed.get('/api/servers').status_code==200
        state,path=new_login()
        now=int(flow.time())
        monkeypatch.setattr(flow,'time',lambda:now+121)
        assert browser.get(path,follow_redirects=False).status_code==400
        assert not browser.get('/api/auth/me').json()['authenticated']


def test_frontend_login_bad_origin_and_tampered_state(full_app):
    from app.auth import frontend_session as flow
    with TestClient(full_app,base_url=BACKEND) as backend:
        assert backend.get('/api/auth/google/start?return_front=true',follow_redirects=False).status_code==400
        assert backend.get('/api/auth/google/finish?ticket=wrong',follow_redirects=False).status_code==400
        with TestClient(full_app,base_url=FRONTEND,headers={flow.PROXY_HEADER:FRONTEND}) as frontend:
            response=frontend.get('/api/auth/google/start?return_front=true',follow_redirects=False)
            state=parse_qs(urlsplit(response.headers['location']).query)['state'][0]
            assert backend.get('/api/auth/google/callback',params={'state':state[:-1]+'!', 'code':'bad'},follow_redirects=False).status_code==400
