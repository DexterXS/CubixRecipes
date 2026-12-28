"""Local SQLite + actual API/router + NEI catalog & installed price snapshots."""
import copy
from pathlib import Path
from types import SimpleNamespace
import pytest
from fastapi import FastAPI,Request
from fastapi.testclient import TestClient
from app.api.staff import router
from app.staff import store,shop
from app.services.item_price_store import ItemPriceStore,validate_rows
from app.items.item_catalog import ItemCatalogService
from app.indexer.itempanel_icon_catalog import ItemPanelIconCatalog
from app.tests.test_staff import ROOT,MEMBER,MGR,OTHER,sample


def rule(registry,price,rule_id='a',meta=0,flags=None,nbt=None):
    return {'registryName':registry,'modId':registry.split(':')[0],'ruleId':rule_id,'meta':meta,'flags':flags or [],'nbt':nbt,'price':price}


@pytest.fixture
def fixture(tmp_path,monkeypatch):
    from app.staff import source,writer
    monkeypatch.setattr(source,'configured',lambda:False)
    monkeypatch.setattr(writer,'ready',lambda:False)
    def fail(*args,**kwargs):pytest.fail('Unexpected Google source/write or external operation')
    monkeypatch.setattr(source,'read_snapshot',fail);monkeypatch.setattr(writer,'write',fail)
    db=store.Store(tmp_path/'personnel.sqlite3')
    def seed(s):
        store.apply_sync(s,sample(),ROOT,store.digest(sample()))
        store.bind(s,ROOT,{'member_id':'HiTech:example','email':MEMBER['email'],'manager':False})
        store.bind(s,ROOT,{'member_id':'HiTech:manager','email':MGR['email'],'manager':True})
        # Change only test fixture balance, not production.
        s['members']['HiTech:example']['balance']=1000
        s['items']['legacy']={'id':'legacy','name':'Старый товар','reference':'old:foo','price':7,'active':True,'unknown_legacy_field':'retain'}
        s['requests']['legacy-req']={'id':'legacy-req','member_id':'HiTech:example','kind':'weekly','description':'Old description','status':'approved','created':'2026-01-01','decision':'OK'}
    db.change(0,seed)
    contexts={}
    for sid,price in [('hitech',100),('hitech-mobile',200)]:
        path=tmp_path/'servers'/sid;path.mkdir(parents=True)
        csv=path/'itempanel.csv'
        csv.write_text('index;item_name;item_id_csv;item_meta_csv;display_name_csv;has_nbt_csv;has_nbt_real;raw_tag_json_short\n'
                       '1;minecraft:stone;1;0;Stone;false;False;{}\n'
                       '2;minecraft:dirt;3;0;Dirt;false;False;{}\n'
                       '3;minecraft:diamond;264;0;Diamond;false;False;{}\n'
                       '4;minecraft:stick;280;0;Stick;false;False;{}\n'
                       '5;minecraft:wool;35;3;Light Blue Wool;false;False;{}\n'
                       '6;mod:cell;400;2;Charged cell;true;True;"{""charge"":123}"\n',encoding='utf-8')
        ic=ItemPanelIconCatalog(csv,path/'icons');ic.scan()
        catalog=ItemCatalogService(csv,path/'itempanel.json',ic);catalog.scan()
        ctx=SimpleNamespace(server_id=sid,admin_data_dir=path,item_catalog_service=catalog)
        contexts[sid]=ctx
        rows=[rule('minecraft:stone',price),rule('minecraft:dirt',.15),rule('minecraft:diamond',999999),
              rule('minecraft:wool',12,meta=3,flags=['META']),rule('mod:cell',10,meta=2,flags=['META','NBT'],nbt='{charge: 123}')]
        ItemPriceStore(path).import_rows(validate_rows(rows),'replace',0)
    users={'root':ROOT,'own':{**MEMBER,'permissions':['tab:staff','staff:request']},
           'no-request':{**MEMBER,'permissions':['tab:staff']},'other':OTHER,
           'manager':{**MGR,'permissions':['tab:staff','staff:manage','staff:request','staff:review']}}
    app=FastAPI()
    @app.middleware('http')
    async def authorization(request:Request,call_next):
        request.state.auth_user=users.get(request.headers.get('x-user'))
        request.state.server_context=contexts[request.headers.get('X-Server-Id','hitech')]
        return await call_next(request)
    app.include_router(router)
    with TestClient(app) as c:
        yield c,db,contexts


def get_quote(c,raw,who='root',sid='hitech'):
    return c.get('/api/personnel/items/quote',params={'raw':raw},headers={'x-user':who,'X-Server-Id':sid})


def change(c,db,op,value,who='root',sid='hitech',revision=None):
    return c.post('/api/personnel/change',headers={'x-user':who,'X-Server-Id':sid},
                  json={'revision':db.read()['revision'] if revision is None else revision,'op':op,'value':value})


def nei(q,**extra):return {'kind':'nei','server_id':q['server_id'],'raw':q['raw'],'price':q['price_dc'],'price_source':'cubix','active':True,**extra}


def test_quotes_selected_server_and_exact_currency(fixture):
    c,db,contexts=fixture;s0=db.read()
    assert get_quote(c,'<minecraft:stone>','other').status_code==403
    assert get_quote(c,'<minecraft:stone>','anon').status_code==401
    q=get_quote(c,'<minecraft:stone>').json()
    assert q['status']=='exact' and q['cubix_price']==100 and q['price_dc']==50
    assert q['server_id']=='hitech' and q['name']=='Stone' and q['meta']==0
    q2=get_quote(c,'<minecraft:stone>',sid='hitech-mobile').json()
    assert q2['price_dc']==100 and q2['server_id']=='hitech-mobile'
    assert get_quote(c,'<minecraft:dirt>').json()['price_dc']==.075
    tagged=get_quote(c,'<mod:cell:2>.withTag({charge: 123})')
    assert tagged.status_code==200,tagged.text
    assert tagged.json()['price_dc']==5 and tagged.json()['nbt'] and tagged.json()['meta']==2
    assert get_quote(c,'<mod:cell:2>.withTag({charge: 345})').status_code==422
    wool=get_quote(c,'<minecraft:wool:3>').json()
    assert wool['price_dc']==6 and wool['meta']==3
    for raw in ('<minecraft:wool:2>','<minecraft:stone:*>','<minecraft:stone>.withTag({foo:1})','<minecraft:stone> * 2','<Minecraft:stone>'):
        assert get_quote(c,raw).status_code==422
    unknown=get_quote(c,'<minecraft:stick>').json()
    assert unknown['status']=='unknown' and unknown['price_dc'] is None
    blocked=get_quote(c,'<minecraft:diamond>').json()
    assert blocked['status']=='restricted' and blocked['price_dc'] is None
    assert db.read()==s0


def test_catalog_root_only_stale_quote_unknown_and_legacy(fixture):
    c,db,contexts=fixture;base=db.read()
    q=get_quote(c,'<minecraft:stone>').json()
    for payload in (nei(q,price=49),nei(q,price=True),nei(q,price_source='manual'),nei(q,server_id='hitech-mobile'),nei(q,raw='<minecraft:wool:*>')):
        assert change(c,db,'item',payload).status_code==422
    assert change(c,db,'item',nei(q),who='own').status_code==403
    assert change(c,db,'item',nei(q),revision=0).status_code==409
    assert db.read()==base
    saved=change(c,db,'item',nei(q,name='Client supplied fake name',reference='fake:ref')).json()
    new=next(x for x in saved['items'] if x['id']!='legacy')
    assert new['name']=='Stone' and new['reference']=='<minecraft:stone>' and new['price']==50
    assert new['price_source']=='cubix' and new['cubix_price']==100
    # Change active installed snapshot after UI quote. Save refuses stale 50 DC.
    ps=ItemPriceStore(contexts['hitech'].admin_data_dir);ps.import_rows(validate_rows([rule('minecraft:stone',120),rule('minecraft:diamond',999999)]),'merge',1)
    assert change(c,db,'item',nei(q,id=new['id'])).status_code==422
    assert db.read()['items'][new['id']]['price']==50
    q2=get_quote(c,'<minecraft:stone>').json()
    assert q2['price_dc']==60
    assert change(c,db,'item',nei(q2,id=new['id'])).status_code==200
    unknown=get_quote(c,'<minecraft:stick>').json()
    assert change(c,db,'item',nei(unknown,price=4,price_source='manual')).status_code==200
    assert change(c,db,'item',nei(unknown,price=2.5,price_source='manual')).status_code==422
    blocked=get_quote(c,'<minecraft:diamond>').json()
    assert change(c,db,'item',nei(blocked,price=1,price_source='manual')).status_code==422
    for kind in shop.SERVICE_KINDS:
        assert change(c,db,'item',{'kind':kind,'name':kind,'price':50,'active':True}).status_code==200
    end=db.read()
    assert end['items']['legacy']==base['items']['legacy']
    assert end['requests']['legacy-req']==base['requests']['legacy-req']
    assert end['members']==base['members'] and end['settings']==base['settings']


def test_purchase_workflow_fractional_and_approval(fixture):
    c,db,_=fixture
    q=get_quote(c,'<minecraft:dirt>').json()
    resp=change(c,db,'item',nei(q));assert resp.status_code==200,resp.text
    dirt=next(x for x in resp.json()['items'] if x.get('raw')==q['raw'])
    q2=get_quote(c,'<minecraft:stone>',sid='hitech-mobile').json()
    resp=change(c,db,'item',nei(q2),sid='hitech-mobile')
    mobile=next(x for x in resp.json()['items'] if x.get('server_id')=='hitech-mobile')
    resp=change(c,db,'item',{'kind':'premium','name':'Премиум','price':50,'active':True})
    service=next(x for x in resp.json()['items'] if x.get('kind')=='premium')
    base={'member_id':'HiTech:example','kind':'purchase','description':'Test request'}
    for item,q in [(dirt,1),(dirt,True),(dirt,65),(mobile,1),(service,2)]:
        assert change(c,db,'request',{**base,'item_id':item['id'],'quantity':q},who='own').status_code==422
    assert change(c,db,'request',{**base,'item_id':service['id'],'quantity':1},who='no-request').status_code==403
    assert change(c,db,'request',{**base,'item_id':service['id'],'quantity':1},who='manager').status_code==403
    resp=change(c,db,'request',{**base,'item_id':dirt['id'],'quantity':40,'cost_dc':1},who='own')
    assert resp.status_code==200,resp.text
    r=next(x for x in resp.json()['requests'] if x.get('item_id')==dirt['id'])
    assert r['cost_dc']==3 and r['quantity']==40 and r['item_name']=='Dirt'
    assert db.read()['members']['HiTech:example']['balance']==1000
    review={'id':r['id'],'status':'approved','reason':'Reviewed locally'}
    assert change(c,db,'review',review,who='own').status_code==403
    assert change(c,db,'review',review,who='manager').status_code==403 # lacks balance right
    assert change(c,db,'review',review).status_code==200
    assert db.read()['members']['HiTech:example']['balance']==997
    assert change(c,db,'review',review).status_code==422
    assert db.read()['members']['HiTech:example']['balance']==997
    # Service request stays pending, no issuer or balance change.
    r=change(c,db,'request',{**base,'item_id':service['id'],'quantity':1},who='own')
    assert r.status_code==200
    assert db.read()['members']['HiTech:example']['balance']==997


def test_request_details_permissions_and_legacy_compatibility(fixture):
    c,db,_=fixture;base={'member_id':'HiTech:example','kind':'leave','description':'Отгул'}
    for d in ({'unexpected':'bad'},{'period_start':'yesterday'},{'period_start':'2026-03-01','period_end':'2026-02-01'},{'period_start':2}):
        assert change(c,db,'request',{**base,'details':d},who='own').status_code==422
    legit={**base,'details':{'period_start':'2026-12-29','period_end':'2027-01-01'}}
    assert change(c,db,'request',legit,who='own').status_code==200
    assert any(r.get('details')==legit['details'] for r in db.read()['requests'].values())
    assert change(c,db,'request',base,who='own').status_code==200


def test_full_application_cookie_policy_and_quote(tmp_path,monkeypatch):
    from base64 import b64encode
    import json
    from itsdangerous import TimestampSigner
    from app.api.routes import create_app
    from app.auth.permissions import ROOT_ADMIN_EMAIL
    from app.auth.service import AuthService
    from app.auth.role_policy import claim,review,policy,save
    from app.staff import source,writer
    monkeypatch.setattr(source,'configured',lambda:False);monkeypatch.setattr(writer,'ready',lambda:False)
    url=f'sqlite:///{tmp_path}/users.db';secret='staff-quote-fixture'
    monkeypatch.setenv('DATABASE_URL',url);monkeypatch.setenv('AUTH_SESSION_SECRET',secret)
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    auth=AuthService(url)
    root=auth.upsert_google_user({'sub':'root','email':ROOT_ADMIN_EMAIL})
    user=auth.upsert_google_user({'sub':'user','email':MEMBER['email']})
    with auth._require_session_factory()() as d:
        claim(d,user.id,'Example','hitech');review(d,user.id,True,'helper')
    directory=tmp_path/'.cubixrecipes_admin'/'servers'/'hitech'
    csv=directory/'itempanel'/'itempanel.csv';csv.parent.mkdir(parents=True)
    csv.write_text('Item Name,Item ID,Item meta,Has NBT,Display Name\nminecraft:stone,1,0,false,Stone\n',encoding='utf-8')
    ItemPriceStore(directory).import_rows(validate_rows([rule('minecraft:stone',100)]),'replace',0)
    db=store.Store(tmp_path/'.cubixrecipes_admin'/'personnel.sqlite3')
    db.change(0,lambda s:store.apply_sync(s,sample(),ROOT,store.digest(sample())))
    app=create_app(config_path=str(tmp_path/'config.json'));app.include_router(router)
    def client(u=None):
        c=TestClient(app,base_url='https://testserver')
        if u:
            c.cookies.set('session',TimestampSigner(secret).sign(b64encode(json.dumps({'user_id':u.id}).encode())).decode(),domain='testserver.local',path='/')
        return c
    headers={'X-Server-Id':'hitech'}
    with client(root) as admin,client(user) as helper,client() as anon:
        endpoint='/api/personnel/items/quote'
        assert anon.get(endpoint,params={'raw':'<minecraft:stone>'},headers=headers).status_code==401
        denied=helper.get(endpoint,params={'raw':'<minecraft:stone>'},headers=headers);assert denied.status_code==403,denied.text
        quote=admin.get(endpoint,params={'raw':'<minecraft:stone>'},headers=headers)
        assert quote.status_code==200,quote.text
        assert quote.json()['price_dc']==50
        initial=helper.get('/api/personnel',headers=headers)
        assert initial.status_code==200 and initial.json()['own']==['HiTech:example']
        request={'member_id':'HiTech:example','kind':'weekly','description':'Own email-linked request'}
        body={'revision':db.read()['revision'],'op':'request','value':request}
        assert helper.post('/api/personnel/change',json=body,headers=headers).status_code==200
        with auth._require_session_factory()() as d:
            p=policy(d);p['roles']['helper']=['tab:staff'];save(d,p)
        body['revision']=db.read()['revision']
        assert helper.post('/api/personnel/change',json=body,headers=headers).status_code==403
