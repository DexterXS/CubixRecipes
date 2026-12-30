import json
from pathlib import Path
import pytest
from app.storage.recipe_drafts import RecipeDraftTemplateStore
from app.services.draft_alternatives import export_drafts

PAYLOAD={'outputRaw':'<minecraft:stone>','sourceText':'recipes.addShaped(<minecraft:stone>, [[<minecraft:dirt>]]);','recipe':{'recipe_type':'ct_shaped'},'name':'Test draft'}


def ref(d):return {'id':d['id'],'expected_updated_at':d['updatedAt']}


def test_folders_archive_restore_and_exact_revision(tmp_path):
    p=tmp_path/'server'/'drafts.json';store=RecipeDraftTemplateStore(p)
    a=store.create_for_user(PAYLOAD,'owner@example.com',origin='mcp');b=store.create_for_user(PAYLOAD,'owner@example.com')
    moved=store.organize([ref(a),ref(b)],'owner@example.com',False,'move','  Next   Wipe  ')
    assert len(moved)==2 and all(r['folder']=='Next Wipe' for r in moved)
    assert all(r['sourceText']==PAYLOAD['sourceText'] and r['recipe']==PAYLOAD['recipe'] for r in moved)
    assert moved[0]['origin']=='mcp' and moved[1]['origin']=='manual'
    with pytest.raises(ValueError):store.organize([ref(a),ref(moved[1])],'owner@example.com',False,'archive')
    assert len(store.list_for_user('owner@example.com',False))==2
    archived=store.organize([ref(x) for x in moved],'owner@example.com',False,'archive')
    assert all(x['archivedAt'] and x['folder']=='Next Wipe' for x in archived)
    assert store.list_for_user('owner@example.com',False)==[]
    assert len(store.list_for_user('owner@example.com',False,include_archived=True))==2
    with pytest.raises(ValueError,match='Restore'):export_drafts(None,archived)
    with pytest.raises(ValueError,match='Restore'):store.update_owned(archived[0]['id'],PAYLOAD,'owner@example.com',archived[0]['updatedAt'])
    restored=store.organize([ref(archived[0])],'owner@example.com',False,'restore')[0]
    assert restored['archivedAt'] is None and restored['folder']=='Next Wipe' and restored['sourceText']==a['sourceText']
    assert len(RecipeDraftTemplateStore(p).list_for_user('owner@example.com',False))==1
    assert len(RecipeDraftTemplateStore(p).list_for_user('owner@example.com',False,include_archived=True))==2


def test_bulk_is_atomic_owner_authorization_and_server_isolation(tmp_path):
    store=RecipeDraftTemplateStore(tmp_path/'hitech'/'drafts.json');other=RecipeDraftTemplateStore(tmp_path/'mobile'/'drafts.json')
    a=store.create_for_user(PAYLOAD,'one@example.com');b=store.create_for_user(PAYLOAD,'two@example.com')
    before=store.storage_path.read_bytes()
    with pytest.raises(PermissionError):store.organize([ref(a),ref(b)],'one@example.com',False,'archive')
    assert store.storage_path.read_bytes()==before
    with pytest.raises(KeyError):other.organize([ref(a)],'one@example.com',True,'archive')
    with pytest.raises(ValueError):store.organize([ref(a),ref(a)],'one@example.com',True,'archive')
    with pytest.raises(ValueError):store.organize([ref(a)],'one@example.com',True,'move','x'*81)
    assert store.storage_path.read_bytes()==before
    admin=store.organize([ref(a),ref(b)],'admin@example.com',True,'archive')
    assert len(admin)==2 and all(x['archivedAt'] for x in admin)
    assert store.list_for_user('one@example.com',False,include_archived=True)[0]['id']==a['id']
    assert store.list_for_user('admin@example.com',True)==[]


def test_legacy_record_read_does_not_change_storage_and_dedup_skips_archive(tmp_path):
    p=tmp_path/'drafts.json';p.write_text(json.dumps({'templates':[dict(PAYLOAD,id='old',createdByEmail='one@example.com',createdAt=1,updatedAt=1)]}));before=p.read_bytes();s=RecipeDraftTemplateStore(p)
    assert s.list_for_user('one@example.com',False)[0]['folder']==''
    assert p.read_bytes()==before
    a=s.create_for_user(PAYLOAD,'one@example.com',deduplicate=True,origin='mcp')
    moved=s.organize([ref(a)],'one@example.com',False,'archive')[0]
    b=s.create_for_user(PAYLOAD,'one@example.com',deduplicate=True,origin='mcp')
    assert b['id']!=moved['id'] and not b['archivedAt']


def test_organization_route_permissions_revision_and_selected_server(tmp_path):
    from fastapi import FastAPI,Request
    from fastapi.testclient import TestClient
    from types import SimpleNamespace
    from app.api.draft_organization import router
    from app.auth.service import PublicUser
    h=RecipeDraftTemplateStore(tmp_path/'hitech'/'drafts.json');m=RecipeDraftTemplateStore(tmp_path/'mobile'/'drafts.json')
    a=h.create_for_user(PAYLOAD,'mod@example.com');b=h.create_for_user(PAYLOAD,'other@example.com')
    users={'mod':PublicUser(1,'mod@example.com',None,None,'moderator',False).as_dict(),
           'admin':PublicUser(2,'admin@example.com',None,None,'admin',False).as_dict(),
           'viewer':PublicUser(3,'viewer@example.com',None,None,'default',False).as_dict()}
    app=FastAPI()
    @app.middleware('http')
    async def inject(request:Request,call_next):
        request.state.auth_user=users.get(request.headers.get('role',''))
        request.state.server_context=SimpleNamespace(recipe_draft_store=m if request.headers.get('server')=='mobile' else h)
        return await call_next(request)
    app.include_router(router);client=TestClient(app);url='/api/recipe-drafts/templates/organization'
    data={'drafts':[ref(a)],'operation':'archive'}
    assert client.patch(url,json=data).status_code==401
    assert client.patch(url,headers={'role':'viewer'},json=data).status_code==403
    assert client.patch(url,headers={'role':'mod','server':'mobile'},json=data).status_code==404
    denied=client.patch(url,headers={'role':'mod'},json={'drafts':[ref(a),ref(b)],'operation':'archive'})
    assert denied.status_code==404
    assert len(h.list_for_user('admin@example.com',True))==2
    result=client.patch(url,headers={'role':'mod'},json=data);assert result.status_code==200,result.text
    archived=result.json()['templates'][0];assert archived['archivedAt']
    assert client.patch(url,headers={'role':'mod'},json=data).status_code==409
    restored=client.patch(url,headers={'role':'admin'},json={'drafts':[ref(archived)],'operation':'restore'})
    assert restored.status_code==200,restored.text
    assert restored.json()['templates'][0]['archivedAt'] is None
    assert len(h.list_for_user('admin@example.com',True))==2
    assert m.list_for_user('admin@example.com',True,include_archived=True)==[]
