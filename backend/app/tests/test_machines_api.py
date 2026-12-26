from types import SimpleNamespace
import json

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.machines import router
from app.machines.adapters import adapter_catalog


def client(tmp_path):
    app=FastAPI()
    @app.middleware('http')
    async def state(request: Request, call_next):
        user=request.headers.get('x-user')
        grants={'reader':['tab:machines'],'editor':['tab:machines','machines:edit'],'hidden':['machines:edit'],'none':[]}
        request.state.auth_user={'permissions':grants[user]} if user else None
        server=request.headers.get('X-Server-Id','pc')
        request.state.server_context=SimpleNamespace(admin_data_dir=tmp_path/server,server_id=server)
        return await call_next(request)
    app.include_router(router)
    return TestClient(app)


def test_machine_api_access_revision_and_preview(tmp_path):
    c=client(tmp_path)
    assert c.get('/api/machines').status_code==401
    assert c.get('/api/machines',headers={'x-user':'none'}).status_code==403
    read={'x-user':'reader','X-Server-Id':'pc'};edit={'x-user':'editor','X-Server-Id':'pc'}
    get=c.get('/api/machines',headers=read)
    assert get.status_code==200 and get.headers['cache-control']=='no-store'
    assert c.get('/api/machines/adapters',headers=read).status_code==200
    adapters=c.get('/api/machines/adapters',headers=read).json()['templates']
    assert len(adapters)>=10
    t=next(t for t in adapters if t['adapter']['template']=='mods.ic2.Compressor.addRecipe({output}, {input});')
    payload={'revision':0,'action':'createTemplate','value':{k:v for k,v in t.items() if k not in {'id','revision'}}}
    assert c.patch('/api/machines',headers={'x-user':'editor'},json=payload).status_code==400
    assert c.patch('/api/machines',headers=read,json=payload).status_code==403
    assert c.patch('/api/machines',headers={'x-user':'hidden'},json=payload).status_code==403
    created=c.patch('/api/machines',headers=edit,json=payload)
    assert created.status_code==200,created.text
    data=created.json();row=data['templates'][0]
    assert c.patch('/api/machines',headers=edit,json=payload).status_code==409
    assert c.get('/api/machines',headers={**read,'X-Server-Id':'mobile'}).json()['templates']==[]
    sample={'input':{'type':'item','code':'minecraft:obsidian','count':9},
            'output':{'type':'item','code':'IC2:itemPartAlloy','count':1}}
    preview={'template':row,'values':sample}
    assert c.post('/api/machines/preview',headers=read,json=preview).status_code==403
    path=tmp_path/'pc'/'machine_catalog.json'
    before=path.read_bytes()
    result=c.post('/api/machines/preview',headers=edit,json=preview)
    assert result.status_code==200,result.text
    assert result.json()['code']=='mods.ic2.Compressor.addRecipe(<IC2:itemPartAlloy>, <minecraft:obsidian> * 9);\n'
    assert result.json()['format']=='zs' and result.json()['verified'] is True
    assert result.json()['warnings']
    assert path.read_bytes()==before
    # A different valid registry operation cannot masquerade as an unchanged saved ID.
    altered=next(t for t in adapters if t['adapter']['operationId']=='ic2.macerator')
    disguised={**altered,'id':row['id'],'revision':row['revision']}
    assert c.post('/api/machines/preview',headers=edit,json={'template':disguised,'values':sample}).status_code==409
    assert c.post('/api/machines/preview',headers=edit,json={**preview,'mode':'replace'}).status_code==422
    assert c.post('/api/machines/preview',headers=edit,json={**preview,'templateRevision':2}).status_code==409
    legacy={**row,'adapter':{'kind':'legacy','template':'opaque();'}}
    assert c.post('/api/machines/preview',headers=edit,json={'template':legacy,'values':sample}).status_code==422
    update={'revision':1,'action':'updateTemplate','value':{**row,'name':'New title'}}
    assert c.patch('/api/machines',headers=edit,json=update).status_code==200
    assert c.post('/api/machines/preview',headers=edit,json=preview).status_code==409


def test_machine_api_malformed_json_does_not_write(tmp_path):
    c=client(tmp_path);h={'x-user':'editor','X-Server-Id':'pc'}
    for raw in ('{','{"revision":0,"revision":0,"action":"createTemplate","value":{}}',
                '{"revision":NaN,"action":"createTemplate","value":{}}'):
        assert c.patch('/api/machines',headers=h,content=raw).status_code==422
    assert not (tmp_path/'pc'/'machine_catalog.json').exists()


def test_machine_preview_replace_and_custom_review_text(tmp_path):
    c=client(tmp_path);h={'x-user':'editor','X-Server-Id':'pc'}
    adapters=c.get('/api/machines/adapters',headers=h).json()['templates']
    t=next(t for t in adapters if t['adapter']['operationId']=='thermal.smelter')
    def item(code):
        return {'type':'item','code':code,'count':1}
    old={'input':item('minecraft:sand'),'input2':item('minecraft:gravel'),
         'output':item('minecraft:glass'),'energy':800}
    new={**old,'input':item('minecraft:dirt'),'output':item('minecraft:stone')}
    payload={'template':t,'values':new,'oldValues':old,'mode':'replace'}
    replaced=c.post('/api/machines/preview',headers=h,json=payload)
    assert replaced.status_code==200,replaced.text
    result=replaced.json()
    assert result['verified'] is True and result['draftOnly'] is False
    assert result['format']=='zs' and len(result['warnings'])>=3
    assert result['code'].splitlines()[0]=='mods.thermalexpansion.Smelter.removeRecipe(<minecraft:sand>, <minecraft:gravel>);'
    assert result['code'].splitlines()[1].startswith('mods.thermalexpansion.Smelter.addRecipe(')
    assert c.post('/api/machines/preview',headers=h,json={**payload,'oldValues':{**old,'input':item('minecraft:sand:*')}}).status_code==422
    assert c.post('/api/machines/preview',headers=h,json={**payload,'mode':'add'}).status_code==422
    # Custom previews can render safe draft text, not verified/exportable code.
    canonical=next(t for t in adapters if t['adapter']['operationId']=='ic2.compressor')
    custom={**canonical,'id':'custom-test','adapter':{'kind':'custom','template':canonical['adapter']['template']}}
    values={'input':item('minecraft:stone'),'output':item('minecraft:dirt')}
    preview=c.post('/api/machines/preview',headers=h,json={'template':custom,'values':values})
    assert preview.status_code==200,preview.text
    info=preview.json()
    assert info['verified'] is False and info['draftOnly'] is True
    assert info['format']=='text' and 'filename' not in info and info['warnings']
    assert info['code'].startswith('// ЧЕРНОВИК:')
    bad={**custom,'adapter':{'kind':'custom','template':custom['adapter']['template']+'print("injected");'}}
    assert c.post('/api/machines/preview',headers=h,json={'template':bad,'values':values}).status_code==422
    assert c.post('/api/machines/preview',headers=h,json={'template':custom,'values':values,'oldValues':values,'mode':'replace'}).status_code==422
    assert not (tmp_path/'pc'/'machine_catalog.json').exists()


def test_machine_preview_enderio_native_xml_metadata(tmp_path):
    import xml.etree.ElementTree as ET
    c=client(tmp_path);h={'x-user':'editor','X-Server-Id':'pc'}
    adapters=c.get('/api/machines/adapters',headers=h).json()['templates']
    t=next(t for t in adapters if t['adapter']['operationId']=='enderio.alloy_smelter_xml')
    values={'energy':800,'input':{'type':'item','code':'minecraft:obsidian','count':3},
            'output':{'type':'item','code':'EnderIO:itemAlloy:1','count':1},'xp':0.5}
    response=c.post('/api/machines/preview',headers=h,json={'template':t,'values':values})
    assert response.status_code==200,response.text
    result=response.json()
    assert result['format']=='xml' and result['filename']=='AlloySmelterRecipes_User.xml'
    assert result['verified'] is True and result['draftOnly'] is False
    assert any('recipeGroup' in warning and 'Core' in warning for warning in result['warnings'])
    tree=ET.fromstring(result['code'])
    assert tree.tag=='AlloySmelterRecipes'
    recipe=tree.find('./recipeGroup/recipe')
    assert recipe is not None and recipe.attrib['energyCost']=='800'
    assert recipe.find('./input/itemStack').attrib=={'modID':'minecraft','itemName':'obsidian','itemMeta':'0','number':'3'}
    assert recipe.find('./output/itemStack').attrib['exp']=='0.5'
    invalid={**values,'input':{**values['input'],'nbt':'{charge: 1}'}}
    assert c.post('/api/machines/preview',headers=h,json={'template':t,'values':invalid}).status_code==422
    assert c.post('/api/machines/preview',headers=h,json={'template':t,'values':values,'oldValues':values,'mode':'replace'}).status_code==422
    assert not (tmp_path/'pc'/'machine_catalog.json').exists()
