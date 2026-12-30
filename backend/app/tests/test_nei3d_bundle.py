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
    assert any(page[0].startswith('icons/nei3d-v2-') for page in sprites['pages'])
    assert store.resource(state['version'],next(page[0] for page in sprites['pages'] if page[0].startswith('icons/nei3d-v2-'))).startswith(b'\x89PNG')
    assert store.icon_index(state['version'])==sprites
    assert store.set_active(state['version'],None,'test')['mode']=='3d'
    assert store.published_index(state['version'])==sprites


def test_active_release_owner_only_and_staged_archive_isolation(tmp_path):
    root=tmp_path/'server';store=Nei3DBundleStore(root/'nei3d')
    def import_one(name,extra=None):
        p=tmp_path/name;fixture_zip(p,extra)
        state=store.start('owner',name,p.stat().st_size);uid=state['id']
        store.append(uid,'owner',0,p.read_bytes());store.finish(uid,'owner');state=wait(store,uid,'owner')
        assert state['status']=='ready',state
        return state['version']
    a=import_one('current.zip');b=import_one('next.zip','reports/next-only.txt');assert a!=b
    app=FastAPI()
    @app.middleware('http')
    async def inject(request:Request,call_next):
        rank=request.headers.get('role','default');server=request.headers.get('server','hitech')
        if rank!='anonymous':
            request.state.auth_user={'role':rank,'email':'root@example.invalid' if rank=='owner' else rank+'@example.invalid','is_root_admin':rank=='owner','permissions':['view','mod-icons:manage','tab:technical']}
            request.state.server_context=SimpleNamespace(admin_data_dir=root if server=='hitech' else tmp_path/'mobile')
        return await call_next(request)
    app.include_router(make_nei3d_router());client=TestClient(app)
    public='/api/nei3d';admin='/api/admin/nei3d';owner={'role':'owner'}
    assert client.get(public+'/active').json()=={'version':None,'mode':'legacy'}
    assert client.get(public+'/icon-index?version='+a).status_code==404
    payload={'version':a,'expected_active':None,'confirmed':True}
    assert client.post(admin+'/publish',json=payload,headers={'role':'admin'}).status_code==403
    assert client.post(admin+'/publish',json=payload|{'confirmed':False},headers=owner).status_code==400
    assert client.post(admin+'/publish',json=payload,headers=owner).json()['active_version']==a
    assert client.get(public+'/active').json()=={'version':a,'mode':'3d'}
    assert client.get(public+'/active',headers={'server':'mobile'}).json()['version'] is None
    assert client.get(public+'/active',headers={'role':'anonymous'}).status_code==403
    current=client.get(public+'/icon-index?version='+a);assert current.status_code==200
    assert current.json()['rows'][0][0]=='<minecraft:stone>'
    result=client.get(public+'/items/1?version='+a);assert result.status_code==200;assert set(result.json())=={'name','model'}
    assert client.get(public+'/files/models/a.json?version='+a).status_code==200
    assert client.get(public+'/files/itempanel.json?version='+a).status_code==404
    assert client.get(public+'/items/-1?version='+a).status_code==404
    for path in ['/icon-index?version=','/items/1?version=','/files/models/a.json?version=']:
        assert client.get(public+path+b).status_code==404
        assert client.get(public+path+a,headers={'server':'mobile'}).status_code==404
    assert client.get(admin+'/icon-index?version='+b).status_code==403
    assert client.get(admin+'/icon-index?version='+b,headers={'role':'admin'}).status_code==200
    versions=client.get(admin+'/versions',headers=owner).json();assert versions['active_version']==a
    assert {v['version']:v['visibility'] for v in versions['versions']}=={a:'active',b:'admin_preview'}
    # No guessing or racing against an already-published release.
    assert client.post(admin+'/publish',json={'version':b,'expected_active':None,'confirmed':True},headers=owner).status_code==409
    assert client.post(admin+'/publish',json={'version':b,'expected_active':a,'confirmed':True},headers=owner).status_code==200
    assert client.get(public+'/active').json()['version']==b
    assert client.get(public+'/files/models/a.json?version='+a).status_code==404
    assert client.get(public+'/files/models/a.json?version='+b).status_code==200
    # The legacy switch is an atomic pointer update, not destructive cleanup.
    assert client.post(admin+'/publish',json={'version':None,'expected_active':b,'confirmed':True},headers=owner).status_code==200
    assert client.get(public+'/active').json()['mode']=='legacy'
    assert client.get(public+'/icon-index?version='+b).status_code==404
    assert (store.versions/a/'bundle.zip').is_file() and (store.versions/b/'bundle.zip').is_file()


def test_normalized_sprite_uses_front_texture_and_fits_visible_content(tmp_path):
    from PIL import Image
    import sqlite3
    from app.services.nei3d_icon_normalize import normalized_index
    def png(size, color, bounds):
        im=Image.new('RGBA',size);im.paste(color,bounds);buf=io.BytesIO();im.save(buf,format='PNG');return buf.getvalue()
    with zipfile.ZipFile(tmp_path/'bundle.zip','w') as archive:
        archive.writestr('icons/source.png',png((48,48),(0,0,255,255),(20,20,28,28)))
        archive.writestr('textures/front.png',png((16,16),(255,0,0,255),(4,5,12,11)))
    with sqlite3.connect(tmp_path/'index.sqlite') as db:
        db.executescript('CREATE TABLE assets(idx INTEGER,payload TEXT); CREATE TABLE items(asset INTEGER,structure INTEGER);')
        db.executemany('INSERT INTO assets VALUES(?,?)',[(0,json.dumps({'kind':'sprite','texture':'textures/front.png'})),(1,json.dumps({'kind':'cube'}))]);db.executemany('INSERT INTO items VALUES(?,0)',[(0,),(1,)])
    raw={'version':'v','pages':[['icons/source.png',48,48]],'rows':[['<test:sprite>',1,0,0,0,48,0],['<test:cube>',2,0,0,0,48,1]]}
    result=normalized_index(tmp_path,raw)
    for row in result['rows']:
        name=result['pages'][row[2]][0];_,_,_,x,y,n,_=row
        with Image.open(tmp_path/'normalized-v2'/Path(name).name) as page:
            tile=page.crop((x,y,x+n,y+n));box=tile.getchannel('A').getbbox();assert max(box[2]-box[0],box[3]-box[1])==42
            colors=set(tile.getdata());assert (255,0,0,255) in colors if row[1]==1 else (0,0,255,255) in colors
    assert normalized_index(tmp_path,raw)==result

def test_delete_closed_version_is_explicit_owner_scoped_and_never_touches_active(tmp_path):
    root=tmp_path/'server';store=Nei3DBundleStore(root/'nei3d')
    def import_one(name,extra):
        p=tmp_path/name;fixture_zip(p,extra)
        u=store.start('owner',name,p.stat().st_size)
        store.append(u['id'],'owner',0,p.read_bytes());store.finish(u['id'],'owner')
        status=wait(store,u['id'],'owner');assert status['status']=='ready',status
        return status['version']
    active=import_one('current.zip',None);closed=import_one('old.zip','reports/old.txt')
    store.set_active(active,None,'owner')
    assert store.resource(closed,'models/a.json') # cached ZIP handle must be closed
    old_path=store._version_path(closed);active_path=store._version_path(active)
    app=FastAPI()
    @app.middleware('http')
    async def inject(request:Request,call_next):
        role=request.headers.get('role','admin')
        request.state.auth_user={'role':role,'email':role+'@example.invalid','is_root_admin':role=='owner','permissions':['view','mod-icons:manage','tab:technical']}
        request.state.server_context=SimpleNamespace(admin_data_dir=root if request.headers.get('server')!='mobile' else tmp_path/'mobile')
        return await call_next(request)
    app.include_router(make_nei3d_router());client=TestClient(app)
    prefix='/api/admin/nei3d/versions/';owner={'role':'owner'}
    payload={'expected_active':active,'confirmed':True}
    assert client.post(prefix+closed+'/delete',json=payload).status_code==403
    assert client.post(prefix+closed+'/delete',json=payload|{'confirmed':False},headers=owner).status_code==400
    assert client.post(prefix+closed+'/delete',json=payload|{'expected_active':None},headers=owner).status_code==409
    assert client.post(prefix+active+'/delete',json=payload,headers=owner).status_code==409
    assert client.post(prefix+closed+'/delete',json=payload,headers=owner|{'server':'mobile'}).status_code in (404,409)
    assert old_path.exists() and active_path.exists()
    result=client.post(prefix+closed+'/delete',json=payload,headers=owner)
    assert result.status_code==200,result.text
    assert result.json()['deleted_version']==closed
    assert not old_path.exists()
    assert active_path.exists() and store.active_version()==active
    assert store.resource(active,'models/a.json')
    assert [r['version'] for r in store.versions_list()]==[active]
    assert client.get('/api/admin/nei3d/items?version='+closed,headers=owner).status_code==404
    assert client.post(prefix+closed+'/delete',json=payload,headers=owner).status_code==404


def test_delete_fails_closed_if_active_pointer_is_invalid_or_index_is_missing(tmp_path):
    store=Nei3DBundleStore(tmp_path/'nei3d');v='a'*24;path=store.versions/v
    path.mkdir(parents=True);(path/'ready.json').write_text(json.dumps({'version':v}),'utf8')
    (store.root/'active.json').write_text(json.dumps({'version':v}),'utf8')
    with pytest.raises(ValueError):store.delete_version(v,None)
    assert path.exists()
    (store.root/'active.json').write_text('{','utf8')
    with pytest.raises(ValueError):store.delete_version(v,None)
    assert path.exists()
