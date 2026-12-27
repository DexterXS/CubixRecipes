from base64 import b64encode
import json
import httpx
import pytest
from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from app.auth.database import NickConnectionRecord
from app.auth.permissions import ROOT_ADMIN_EMAIL
from app.auth.ranks import RANKS, permissions_for
from app.auth.role_policy import policy, save, claim, review
from app.auth.service import AuthService
from app.nicks import proxy, connection


@pytest.fixture
def setup(tmp_path,monkeypatch):
    from app.api.routes import create_app
    url=f'sqlite:///{tmp_path}/users.db'
    secret='fixture-cookie-source-not-production'
    monkeypatch.setenv('DATABASE_URL',url)
    monkeypatch.setenv('AUTH_SESSION_SECRET',secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    auth=AuthService(url)
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    reader=auth.upsert_google_user({'sub':'user','email':'nicks-test@example.org'})
    with auth._require_session_factory()() as db:
        claim(db,reader.id,'TestNickReader','hitech')
        review(db,reader.id,True,'default')
    app=create_app(config_path=str(tmp_path/'config.json'))
    def client(user=None):
        c=TestClient(app,base_url='https://testserver')
        if user:
            c.cookies.set('session',TimestampSigner(secret).sign(b64encode(json.dumps({'user_id':user.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    def grants(rights):
        with auth._require_session_factory()() as db:
            p=policy(db);p['roles']['default']=rights;save(db,p)
    with client(root) as admin, client(reader) as player, client() as anon:
        yield admin,player,anon,grants,auth


def test_private_defaults_and_settings(setup,monkeypatch):
    admin,player,anon,grants,auth=setup
    for role in RANKS:assert not {'tab:nicks','nicks:export'} & permissions_for(role)
    for endpoint in ('/api/nicks','/api/nicks/export.txt','/api/nicks/settings'):
        assert anon.get(endpoint).status_code==401
        assert player.get(endpoint).status_code==403
    assert admin.get('/api/nicks').status_code==503
    url='/api/nicks/settings'
    initial=admin.get(url)
    assert initial.json()=={'base_url':connection.ORIGIN,'token_configured':False,'enabled':False}
    assert 'no-store' in initial.headers['cache-control']
    body={'base_url':connection.ORIGIN+'/api/nicks','enabled':True,'token':'sample-secret'}
    for address in ('https://example.com','https://nick.dexterxi.de.evil.test','http://nick.dexterxi.de','https://nick.dexterxi.de@elsewhere.test','https://nick.dexterxi.de/?key=unsafe'):
        r=admin.put(url,json={**body,'base_url':address})
        assert r.status_code==422 and 'sample-secret' not in r.text
    assert admin.put(url,json={**body,'token':''}).status_code==422
    r=admin.put(url,json=body)
    assert r.status_code==200 and r.json()['token_configured'] and 'sample-secret' not in r.text
    assert 'sample-secret' not in admin.get(url).text
    with auth._require_session_factory()() as db:
        ciphertext=db.get(NickConnectionRecord,1).sealed
        assert 'sample-secret' not in ciphertext and len(ciphertext)>40
    assert admin.put(url,json={**body,'enabled':False,'token':''}).status_code==200
    assert admin.get('/api/nicks').status_code==503
    assert admin.put(url,json={**body,'token':''}).json()['enabled']
    assert connection.token_for_request(auth._require_session_factory())=='sample-secret'
    grants(['tab:technical','settings:manage','tab:nicks','nicks:export'])
    assert player.get(url).status_code==403
    assert player.put(url,json=body).status_code==403
    assert admin.put(url,content='x=1',headers={'Content-Type':'text/plain'}).status_code==415
    monkeypatch.setenv('NICKSYNC_ENCRYPTION_SECRET','intentionally-rotated-secret')
    assert admin.get('/api/nicks').status_code==503


def test_read_export_filters_pagination_and_revocation(setup,monkeypatch):
    admin,player,_,grants,_=setup
    admin.put('/api/nicks/settings',json={'base_url':connection.ORIGIN,'enabled':True,'token':'fake-test-fixture'})
    calls=[]
    def handler(req):
        calls.append(req)
        assert req.headers['authorization']=='Bearer fake-test-fixture'
        assert req.url.host=='nick.dexterxi.de'
        if req.url.path.endswith('.txt'):
            return httpx.Response(200,headers={'Content-Type':'text/plain; charset=utf-8'},content='Alice\nAlfred\n'.encode())
        more=not req.url.params.get('after')
        return httpx.Response(200,json={'items':[{'nickname':'Alice' if more else 'Alfred','servers':'HiTech','secret_extra':'x'}],
                                       'count':1,'has_more':more,'next_cursor':'opaque:next' if more else None,
                                       **({'total_matching':2} if more else {}),'role':'admin','quota':'private'})
    monkeypatch.setattr(proxy,'client',lambda:httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    filters={'wipe_date':'2026-12-25','search':'Al','match':'contains','server':'HiTech #1,HiTech Mobile',
             'min_nick_length':'2','max_nick_length':'50','sort':'last_online_desc','online':'online','activity_data':'real',
             **{k:'2026-12-25' for k in proxy.DATES-{'wipe_date'}}}
    grants(['tab:nicks'])
    r=player.get('/api/nicks',params={**filters,'limit':'1'})
    assert r.status_code==200,r.text
    assert r.json()=={'count':1,'items':[{'nickname':'Alice','servers':'HiTech'}],'has_more':True,'next_cursor':'opaque:next','total_matching':2}
    assert dict(calls[-1].url.params)=={**filters,'limit':'1'}
    assert player.get('/api/nicks',params={'after':'opaque:next','limit':1}).json()['items'][0]['nickname']=='Alfred'
    assert player.get('/api/nicks/export.txt',params=filters).status_code==403
    grants(['nicks:export'])
    assert player.get('/api/nicks/export.txt',params=filters).status_code==403
    grants(['tab:nicks','nicks:export'])
    r=player.get('/api/nicks/export.txt',params=filters)
    assert r.status_code==200 and r.text=='Alice\nAlfred\n'
    assert 'attachment' in r.headers['content-disposition'] and 'no-store' in r.headers['cache-control']
    assert dict(calls[-1].url.params)==filters
    n=len(calls)
    for params in ({'url':'https://example.org'}, {'limit':201},{'min_nick_length':8,'max_nick_length':2},{'wipe_date':'yesterday'},{'token':'abc'},{'online':'foo'}):
        assert player.get('/api/nicks',params=params).status_code==422
    assert player.get('/api/nicks/export.txt',params={'after':'not an export filter'}).status_code==422
    assert player.get('/api/nicks',params=[('search','a'),('search','b')]).status_code==422
    grants([])
    assert player.get('/api/nicks').status_code==403
    assert len(calls)==n


@pytest.mark.parametrize('upstream_status,local_status',[(401,502),(403,502),(429,429),(422,422),(302,502),(500,502)])
def test_upstream_errors_are_safe(monkeypatch,upstream_status,local_status):
    import asyncio
    called=[]
    def handler(req):
        called.append(req.url)
        return httpx.Response(upstream_status,text='DO_NOT_ECHO',headers={'Location':'https://rejected.invalid'})
    monkeypatch.setattr(proxy,'client',lambda:httpx.AsyncClient(transport=httpx.MockTransport(handler),follow_redirects=False))
    with pytest.raises(Exception) as info:
        asyncio.run(proxy.export_file('test-only',{}))
    assert info.value.status_code==local_status and 'DO_NOT_ECHO' not in str(info.value)
    assert len(called)==1
