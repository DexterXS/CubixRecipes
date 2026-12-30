from __future__ import annotations

import hashlib
import io
import json
import os
import time
import zipfile
import struct
from types import SimpleNamespace
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.nei3d import make_nei3d_router
from app.auth.permissions import permission_for_request
from app.services.nei3d_bundle import Nei3DBundleStore, JsonStream, safe_member, validate_inventory, close_zip_cache, CHUNK_BYTES


def fixture_zip(path: Path, bad_member: str | None = None):
    model={'kind':'runtime_mesh','model':'models/a.json','texture':'textures/a.png'}
    rows=[{'category':'structure','name':'Structure','asset':0,'preview_icon':['icons/a.png',0,0,48]}]
    item={'ordinal':1,'id':'minecraft:stone','name':'Stone','meta':0,'numeric':1,
          'snbt':'{id:1s,Damage:0s}','has_nbt':False,'variant_key':'a','asset':0,'icon':['icons/a.png',0,0,48],'model_kind':'runtime_mesh'}
    data={'catalog.json':json.dumps({'rows':rows,'assets':[model]}).encode(),
          'items.jsonl':(json.dumps(item)+'\n').encode(),'itempanel.csv':b'Item Name,Item ID,Item meta,Has NBT,Display Name\nminecraft:stone,1,0,false,Stone\n',
          'itempanel.json':b'{id:1s,Damage:0s}\n','models/a.json':b'{"parts":[]}','textures/a.png':b'PNG','icons/a.png':b'\x89PNG\r\n\x1a\n'+struct.pack('>I',13)+b'IHDR'+struct.pack('>II',48,48)}
    if bad_member:data[bad_member]=b'bad'
    manifest={'schema':'cubixrecipe.nei.bundle','schema_version':1,'pack':'HiTech','native_rows':1,
              'files':{k:{'size':len(v),'sha256':hashlib.sha256(v).hexdigest()} for k,v in data.items()}}
    with zipfile.ZipFile(path,'w') as z:
        for k,v in data.items():z.writestr(k,v)
        z.writestr('manifest.json',json.dumps(manifest))


def wait(store,uid,owner):
    for _ in range(150):
        s=store.status(uid,owner)
        if s['status'] in {'error','ready'}:return s
        time.sleep(.02)
    raise AssertionError('Import timed out')


def test_streaming_catalog():
    blob=json.dumps({'stats':{'assets':1},'rows':[{'v':'a'*120000},{'v':2}],'assets':[{'kind':'runtime_mesh'}]})
    assert list(JsonStream(io.StringIO(blob)).arrays({'rows','assets'}))==[
        ('rows',0,{'v':'a'*120000}),('rows',1,{'v':2}),('assets',0,{'kind':'runtime_mesh'})]


def test_zip_upload_and_server_isolation(tmp_path):
    p=tmp_path/'fixture.zip';fixture_zip(p)
    store=Nei3DBundleStore(tmp_path/'hitech')
    state=store.start('admin','fixture.zip',p.stat().st_size);uid=state['id']
    store.append(uid,'admin',0,p.read_bytes())
    # Retry a committed chunk without appending duplicate bytes.
    assert store.append(uid,'admin',0,p.read_bytes())['received']==p.stat().st_size
    with pytest.raises(KeyError):store.status(uid,'another')
    store.finish(uid,'admin');final=wait(store,uid,'admin');assert final['status']=='ready',final
    rev=final['version']
    assert store.items(rev,'stone',1,48,False)['total']==1
    assert store.items(rev,'%',1,48,False)['total']==0
    assert store.items(rev,'',1,48,True)['total']==1
    assert store.item(rev,1)['model']['kind']=='runtime_mesh'
    assert store.icon_index(rev)=={'version':rev,'pages':[['icons/a.png',48,48]],'rows':[['<minecraft:stone>',1,0,0,0,48,0]]}
    assert store.resource(rev,'models/a.json')==b'{"parts":[]}'
    with pytest.raises(KeyError):store.resource(rev,'manifest.json')
    with pytest.raises(KeyError):store.resource(rev,'../manifest.json')
    other=Nei3DBundleStore(tmp_path/'mobile')
    assert other.versions_list()==[]
    with pytest.raises(KeyError):other.item(rev,1)


def test_invalid_zip_paths(tmp_path):
    assert not safe_member('../escape')
    assert not safe_member('C:\\Windows\\bad')
    p=tmp_path/'bad.zip';fixture_zip(p,'../escape')
    with zipfile.ZipFile(p) as z:
        with pytest.raises(ValueError):validate_inventory(z)


def test_admin_routes_enforce_rank_even_if_permission_granted(tmp_path):
    app=FastAPI()
    @app.middleware('http')
    async def inject(request:Request,call_next):
        role=request.headers.get('role','moderator')
        request.state.auth_user={'role':role,'email':'example@test.invalid','permissions':['mod-icons:manage','tab:technical']}
        request.state.server_context=SimpleNamespace(admin_data_dir=tmp_path/'server')
        return await call_next(request)
    app.include_router(make_nei3d_router())
    client=TestClient(app)
    assert permission_for_request('GET','/api/admin/nei3d/versions')=='mod-icons:manage'
    for role in ['default','moderator','junior_admin']:
        assert client.get('/api/admin/nei3d/versions',headers={'role':role}).status_code==403
        assert client.get('/api/admin/nei3d/icon-index?version='+'0'*24,headers={'role':role}).status_code==403
        assert client.get('/api/admin/nei3d/files/models/a.json?version='+'0'*24,headers={'role':role}).status_code==403
    response=client.get('/api/admin/nei3d/versions',headers={'role':'admin'})
    assert response.status_code==200
    assert response.json()['legacy_active'] is True
    assert response.headers['cache-control']=='private, no-store'

@pytest.fixture(autouse=True)
def clear_zip_handles():
    yield
    close_zip_cache()


def test_real_export_bundle_if_provided(tmp_path):
    supplied=os.environ.get('CUBIX_NEI3D_TEST_ZIP')
    if not supplied:
        pytest.skip('Real 145 MB fixture not supplied')
    p=Path(supplied)
    store=Nei3DBundleStore(tmp_path/'actual')
    u=store.start('test',p.name,p.stat().st_size)
    with p.open('rb') as f:
        i=0
        while body:=f.read(CHUNK_BYTES):
            store.append(u['id'],'test',i,body);i+=1
    store.finish(u['id'],'test')
    deadline=time.monotonic()+180
    while time.monotonic()<deadline:
        state=store.status(u['id'],'test')
        if state['status'] in {'error','ready'}:break
        time.sleep(.5)
    assert state['status']=='ready',state
    r=store.items(state['version'],'cubix_trading:market',1,48,False)
    assert r['total']>=1
    item=store.item(state['version'],r['items'][0]['key'])
    assert item['model']['kind']=='runtime_mesh'
    assert store.resource(state['version'],item['model']['model'])
    assert store.versions_list()[0]['items']>=31000
    sprites=store.icon_index(state['version']);assert len(sprites['rows'])>=25000
    assert any(row[0]=='<minecraft:stone>' for row in sprites['rows'])
    assert all(0<=row[2]<len(sprites['pages']) for row in sprites['rows'])
