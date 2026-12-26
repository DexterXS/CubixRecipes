import base64
import gzip
import hashlib
import json
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from app.auth.permissions import permission_for_request
from app.api.command_reference import store
from app.storage.command_reference import CommandReferenceStore, ReferenceConflict, ReferenceUnavailable, initialize_from_environment, append_from_environment

def fixture_data():
    e={'id':'demo','command':'/example list <id>','category':'Example','subcategory':'','description':'List entries',
       'status':'review','scope':'unknown','kind':'command','notes':'','sources':['synthetic'],
       'sourceRows':['source-1'],'examples':['/example list 1'],'exampleWarnings':['/example list 1'],'verifiedAt':''}
    return {'schemaVersion':1,'revision':0,'entries':[e],'audit':{'rawRows':1}}

@pytest.fixture
def seed(tmp_path):
    p=tmp_path/'seed.json';p.write_text(json.dumps(fixture_data()));return p

def test_empty_default_and_private_fixture(tmp_path,seed):
    assert CommandReferenceStore(tmp_path/'empty.json').read()['entries']==[]
    assert CommandReferenceStore(tmp_path/'reference.json',seed).read()['entries'][0]['command']=='/example list <id>'

def test_atomic_edits_and_redeployment(tmp_path,seed):
    p=tmp_path/'reference.json';s=CommandReferenceStore(p,seed)
    before=s.read();e=before['entries'][0].copy();e['description']='Обновили описание'
    saved=s.change(before['revision'],'upsert',e)
    assert saved['revision']==1 and len(saved['entries'])==len(before['entries'])
    assert CommandReferenceStore(p).read()['entries'][0]['description']=='Обновили описание'
    with pytest.raises(ReferenceConflict):s.change(0,'archive',e['id'])
    assert s.change(1,'archive',e['id'])['revision']==2
    assert s.read()['entries'][0]['status']=='archive'

def test_duplicate_merge_and_verified_scope(tmp_path,seed):
    s=CommandReferenceStore(tmp_path/'reference.json',seed);data=s.read()
    e=data['entries'][0].copy();e['kind']='command';e['scope']='unknown';e['command']='/unique test';e['id']='new'
    e['status']='verified';e['verifiedAt']='2026-12-26'
    with pytest.raises(ValueError):s.change(0,'upsert',e)
    e['scope']='pc'
    assert s.change(0,'upsert',e)['revision']==1
    with pytest.raises(ValueError):s.change(1,'upsert',{**e,'id':'other'})
    e2={**e,'command':'/unique mobile','id':'new2','scope':'mobile'}
    merged=s.change(1,'merge',[e2])
    assert len(merged['entries'])==len(data['entries'])+2

def test_unreadable_store_not_overwritten(tmp_path):
    p=tmp_path/'reference.json';p.write_text('broken')
    with pytest.raises(ReferenceUnavailable):CommandReferenceStore(p).change(0,'archive','unknown')
    assert p.read_text()=='broken'

def test_permissions_and_shared_path(tmp_path):
    context=SimpleNamespace(admin_data_dir=tmp_path/'servers'/'pc')
    def request(role):
        return SimpleNamespace(state=SimpleNamespace(auth_user={'role':role,'email':'someone@example.com'},server_context=context))
    assert permission_for_request('GET','/api/command-reference')=='templates:create'
    assert permission_for_request('PATCH','/api/command-reference')=='recipes:edit'
    assert store(request('moderator')).path==tmp_path/'command_reference.json'
    with pytest.raises(HTTPException) as e:store(request('moderator'),True)
    assert e.value.status_code==403
    with pytest.raises(HTTPException):store(request('default'))
    context.admin_data_dir=tmp_path/'servers'/'mobile'
    assert store(request('admin'),True).path==tmp_path/'command_reference.json'

def test_rest_roundtrip(tmp_path):
    from fastapi import FastAPI, Request
    from fastapi.testclient import TestClient
    from app.api.command_reference import router
    app=FastAPI()
    @app.middleware('http')
    async def inject(request:Request, call_next):
        role=request.headers.get('x-test-role','moderator')
        request.state.auth_user={'role':role,'email':'staff@example.org'}
        request.state.server_context=SimpleNamespace(admin_data_dir=tmp_path/'servers'/'pc')
        return await call_next(request)
    app.include_router(router)
    with TestClient(app) as client:
        loaded=client.get('/api/command-reference')
        assert loaded.status_code==200 and loaded.json()['entries']==[]
        entry=fixture_data()['entries'][0]
        payload={'revision':0,'action':'upsert','value':{**entry,'description':'Проверка API'}}
        assert client.patch('/api/command-reference',json=payload).status_code==403
        assert client.patch('/api/command-reference',headers={'x-test-role':'admin'},json=payload).status_code==200
        assert client.patch('/api/command-reference',headers={'x-test-role':'admin'},json=payload).status_code==409
        assert client.get('/api/command-reference').json()['revision']==1

def test_private_seed_integrity_and_no_overwrite(tmp_path,monkeypatch):
    raw=json.dumps(fixture_data()).encode();encoded=base64.b64encode(gzip.compress(raw)).decode()
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_IMPORT_COUNT','2')
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_IMPORT_0',encoded[:30])
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_IMPORT_1',encoded[30:])
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_IMPORT_SHA256','wrong')
    with pytest.raises(ReferenceUnavailable):initialize_from_environment(tmp_path)
    assert not (tmp_path/'command_reference.json').exists()
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_IMPORT_SHA256',hashlib.sha256(raw).hexdigest())
    assert initialize_from_environment(tmp_path)==1
    s=CommandReferenceStore(tmp_path/'command_reference.json')
    assert s.read()['revision']==1
    assert s.change(1,'archive','demo')['revision']==2
    assert initialize_from_environment(tmp_path) is None
    assert s.read()['entries'][0]['status']=='archive'

def test_private_append_atomic_idempotent(tmp_path,seed,monkeypatch):
    s=CommandReferenceStore(tmp_path/'command_reference.json',seed)
    old=s.read()['entries'][0]
    s.change(0,'upsert',old)
    entry={**old,'id':'fresh','command':'/fresh help'}
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_APPEND_JSON',json.dumps([entry]))
    assert append_from_environment(tmp_path)==1
    assert s.read()['revision']==2
    assert len(s.read()['entries'])==2
    s.change(2,'archive','fresh')
    assert append_from_environment(tmp_path) is None
    assert s.read()['entries'][-1]['status']=='archive'
    before=s.read()
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_APPEND_JSON',json.dumps([{**entry,'id':'collision'}, {**entry,'id':'other','command':'/other'}]))
    with pytest.raises(ReferenceUnavailable): append_from_environment(tmp_path)
    assert s.read()==before

def test_private_append_missing_catalog(tmp_path,monkeypatch):
    monkeypatch.setenv('CUBIX_COMMAND_REFERENCE_APPEND_JSON',json.dumps(fixture_data()['entries']))
    with pytest.raises(ReferenceUnavailable): append_from_environment(tmp_path)
    assert not (tmp_path/'command_reference.json').exists()
