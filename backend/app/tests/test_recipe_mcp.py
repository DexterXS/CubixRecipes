import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.routes import serialize_recipe, _recipe_browse_station
from app.auth.service import PublicUser
from app.items.item_catalog import ItemCatalogEntry
from app.mcp.router import make_mcp_router
from app.mcp.costs import PriceLookup
from app.parsers.recipe_parser import RecipeParser
from app.storage.recipe_drafts import RecipeDraftTemplateStore
from app.storage.zs_storage import ZsStorage
from app.services.item_price_store import ItemPriceStore


class RecipeMcpTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.parser=RecipeParser()
        self.user=PublicUser(7,'tester@example.com','Tester',None,'admin',False)
        self.other=PublicUser(8,'other@example.com','Other',None,'moderator',False)
        self.users={7:self.user,8:self.other}
        self.contexts={}
        for server in ('pc','mobile'):
            directory=self.root/server
            scripts=directory/'scripts'
            scripts.mkdir(parents=True)
            (scripts/'native.zs').write_text('recipes.addShaped(<minecraft:stone>, [[<minecraft:iron_ingot>]]);\n')
            storage=ZsStorage(str(scripts))
            storage.scan()
            entries=[ItemCatalogEntry(k,k,None,0,False,k,raw=f'<{k}>') for k in ('minecraft:stone','minecraft:iron_ingot','minecraft:gold_ingot')]
            self.contexts[server]=SimpleNamespace(server_id=server,name=server,admin_data_dir=directory,parser=self.parser,storage=storage,
                recipe_draft_store=RecipeDraftTemplateStore(directory/'drafts.json'),item_catalog_service=SimpleNamespace(entries=entries))
            ItemPriceStore(directory).import_rows([dict(registryName='minecraft:iron_ingot',modId='minecraft',ruleId='1',meta=0,flags=['META'],price=2),
                dict(registryName='minecraft:stone',modId='minecraft',ruleId='2',meta=0,flags=['META'],price=3),
                dict(registryName='minecraft:gold_ingot',modId='minecraft',ruleId='3',meta=0,flags=['META'],price=4)],'replace',0)
        app=FastAPI()
        @app.middleware('http')
        async def fake_session(request:Request,call_next):
            # In production the existing authenticated API middleware supplies these.
            session=request.headers.get('test-session')
            if session:
                request.state.auth_user=self.users[int(session)].as_dict()
                request.state.server_context=self.contexts[request.headers.get('X-Server-Id','pc')]
            return await call_next(request)
        app.include_router(make_mcp_router(SimpleNamespace(get_context=self.contexts.get),SimpleNamespace(is_configured=True,get_user=self.users.get),
           SimpleNamespace(is_allowed=lambda user: True),self.root,serialize_recipe,_recipe_browse_station,[]))
        self.client=TestClient(app)
        r=self.client.post('/api/mcp/keys',headers={'test-session':'7','X-Server-Id':'pc'},json={'label':'test','days':30})
        self.assertEqual(r.status_code,200,r.text)
        self.key=r.json()
        self.headers={'Authorization':'Bearer '+self.key['token']}
        self.spec={'recipe_type':'hypercube','output_raw':'<minecraft:stone>','output_amount':2,
                   'matrix':[[None]*3 for _ in range(18)],'cube_parameter':20,'cube_rotatable':True}
        self.spec['matrix'][0][0]='<minecraft:iron_ingot> * 3 | <minecraft:gold_ingot> * 2'

    def tearDown(self):
        self.temp.cleanup()

    def rpc(self,method,params=None,headers=None):
        return self.client.post('/api/mcp',headers=self.headers if headers is None else headers,
            json={'jsonrpc':'2.0','id':1,'method':method,'params':params or {}})

    def call(self,name,args=None):
        r=self.rpc('tools/call',{'name':name,'arguments':args or {}})
        self.assertEqual(r.status_code,200,r.text)
        result=r.json()['result']
        self.assertFalse(result.get('isError'),result)
        return result['structuredContent']

    def test_resource_tools_are_read_only(self):
        found=self.call('search_resources',{'tag':'form:ingot','limit':10})
        self.assertEqual(found['total'],2)
        selected=self.call('search_resources',{'tags':['material:iron','form:ingot'],'domain':'vanilla','family':'minecraft','limit':10})
        self.assertEqual(selected['total'],1)
        self.assertEqual(selected['items'][0]['raw'],'<minecraft:iron_ingot>')
        profile=self.call('get_resource_profile',{'raw':'<minecraft:iron_ingot>'})
        self.assertEqual(profile['local']['price']['status'],'installed')
        self.assertEqual(profile['local']['price']['price'],2)
        self.assertEqual(profile['local']['recipe_counts']['used'],1)
        similar=self.call('find_similar_resources',{'raw':'<minecraft:iron_ingot>','limit':2})
        self.assertEqual(similar['items'][0]['raw'],'<minecraft:gold_ingot>')

    def test_progression_stage_discovery(self):
        summary=self.call('get_progression_stages')
        self.assertEqual(len(summary['stages']),7)
        self.assertEqual(sum(summary['counts'].values()),3)
        rows=self.call('search_resources',{'stage':2})
        self.assertTrue(all(i['progression']['stage']==2 for i in rows['items']))
        self.assertEqual(self.call('list_recipes',{'stage':1})['total'],1)
        self.assertEqual(self.call('find_uncatalogued_crafts',{'stage':2})['total'],2)
        self.assertEqual(len(self.call('get_recipe_design_rules',{'stage':5})['stage_guidance'])>0,True)
        checked=self.call('review_recipe_design',{**self.spec,'target_stage':5})
        self.assertEqual(checked['progression']['target_stage'],5)

    def test_design_tools_read_only(self):
        before=self.call('list_drafts')['total']
        rules=self.call('get_recipe_design_rules',{'station':'hypercube','output_kind':'machine'})
        self.assertEqual(rules['stations'][0]['dimensions'],[18,3])
        self.assertEqual(rules['templates'][0]['output_kind'],'machine')
        review=self.call('review_recipe_design',self.spec)
        self.assertTrue(review['advisory'])
        self.assertEqual(review['geometry']['capacity'],54)
        self.assertEqual(review['geometry']['occupied'],1)
        self.assertTrue(review['geometry']['cube_rotatable'])
        self.assertEqual(self.call('list_drafts')['total'],before)
        descriptors=self.rpc('tools/list').json()['result']['tools']
        for name in ('get_recipe_design_rules','review_recipe_design'):
            self.assertTrue(next(t for t in descriptors if t['name']==name)['annotations']['readOnlyHint'])

    def test_resource_annotation_mcp_partial_updates(self):
        raw='<minecraft:iron_ingot>'
        self.call('annotate_resource',{'raw':raw,'expected_revision':0,'rarity':'common','category':'material'})
        updated=self.call('annotate_resource',{'raw':raw,'expected_revision':1,'material':'iron'})
        self.assertEqual(updated['global']['rarity'],'common')
        self.assertIn('rarity:common',updated['global']['vector'])
        self.assertEqual(updated['annotation']['revision'],2)

    def test_manual_progression_mcp_is_used_by_filters_and_design(self):
        raw='<minecraft:stone>'
        base=self.call('get_resource_profile',{'raw':raw})['global']['progression']
        updated=self.call('annotate_resource',{'raw':raw,'expected_revision':0,'progression_stage':7})
        self.assertEqual(updated['global']['progression']['stage'],7)
        self.assertTrue(updated['global']['progression']['manual'])
        self.assertEqual(updated['global']['progression']['automatic_stage'],base['stage'])
        self.assertEqual(self.call('list_recipes',{'stage':7})['total'],1)
        self.assertEqual(self.call('get_recipe_design_rules',{'raw':raw})['target_stage'],7)
        self.assertEqual(self.call('get_progression_stages')['manual_count'],1)
        self.assertEqual(self.call('search_resources',{'stage':7})['items'][0]['progression']['revision'],1)
        cleared=self.call('annotate_resource',{'raw':raw,'expected_revision':1,'progression_stage':None})
        self.assertFalse(cleared['global']['progression']['manual'])
        self.assertEqual(cleared['global']['progression']['stage'],base['stage'])
        self.assertEqual(self.call('list_recipes',{'stage':7})['total'],0)

    def test_server_snapshot_mcp_admin_sync_and_read_only_site(self):
        from app.tests.test_server_recipe_snapshots import summary,detail
        row=summary()
        args={'run_id':'observed','source':'minecraft:crafting','observed_at':'2026-12-23T07:00:00Z','expected_total':1,'offset':0,'recipes':[row]}
        self.assertEqual(self.call('sync_server_recipe_batch',args)['received'],1)
        self.assertEqual(self.call('list_server_recipes')['total'],0)
        self.assertEqual(self.call('sync_server_recipe_details',{'run_id':'observed','recipes':[detail(row,0)]})['details_stored'],1)
        self.assertTrue(self.call('finalize_server_recipe_snapshot',{'run_id':'observed'})['current'])
        self.assertEqual(self.call('get_server_recipe_sync_status')['sources'][0]['received'],1)
        self.assertEqual(self.call('list_server_recipes')['items'][0]['site_output_match_count'],1)
        self.assertEqual(self.call('find_recipes',{'raw':'<minecraft:stone>'})['server_snapshot']['total'],1)
        self.assertEqual(self.call('get_resource_profile',{'raw':'<minecraft:stone>'})['local']['server_snapshot']['total'],1)
        self.assertEqual(self.call('get_server_recipe',{'run_id':'observed','id':row['id']})['detail'],detail(row,0))
        self.assertEqual(len(self.contexts['pc'].storage.list_recipes()),1)
        self.users[7]=self.other.__class__(7,self.user.email,None,None,'moderator',False)
        denied=self.rpc('tools/call',{'name':'sync_server_recipe_batch','arguments':args}).json()['result']
        self.assertTrue(denied['isError'])

    def test_protocol_and_security(self):
        self.assertEqual(self.rpc('tools/list',headers={}).status_code,401)
        self.assertEqual(self.rpc('tools/list',headers={**self.headers,'X-Server-Id':'mobile'}).status_code,403)
        self.assertEqual(self.rpc('tools/list',headers={**self.headers,'Origin':'https://evil.example'}).status_code,403)
        self.assertEqual(self.rpc('initialize',{'protocolVersion':'2025-03-26'}).json()['result']['protocolVersion'],'2025-03-26')
        notification=self.client.post('/api/mcp',headers=self.headers,json={'jsonrpc':'2.0','method':'notifications/initialized'})
        self.assertEqual(notification.status_code,202)
        tools=self.rpc('tools/list').json()['result']['tools']
        self.assertEqual(len(tools),32)
        self.assertNotIn('publish_recipe',[t['name'] for t in tools])
        self.assertEqual(self.call('get_context')['server_id'],'pc')
        self.assertEqual(self.call('list_manual_price_changes')['changes'],[])
        self.assertEqual(self.call('get_calculated_price',{'raw':'<minecraft:stone>'})['status'],'exact')
        listing=self.client.get('/api/mcp/keys',headers={'test-session':'7'}).json()
        self.assertNotIn(self.key['token'],json.dumps(listing))
        self.assertNotIn(self.key['token'],(self.root/'mcp_keys.json').read_text())
        self.assertEqual(self.client.delete('/api/mcp/keys/'+self.key['id'],headers={'test-session':'8'}).status_code,404)
        self.assertEqual(self.client.delete('/api/mcp/keys/'+self.key['id'],headers={'test-session':'7'}).status_code,200)
        self.assertEqual(self.rpc('tools/list').status_code,401)

    def test_draft_lifecycle_and_readonly_export(self):
        original=(self.root/'pc/scripts/native.zs').read_text()
        v=self.call('validate_recipe',self.spec)
        self.assertEqual(v['cost']['input_min'],6)
        self.assertEqual(v['cost']['input_max'],8)
        self.assertEqual(v['cost']['output']['total'],6)
        self.assertIn('CubeWorkbench.addRecipe',v['script'])
        self.assertEqual(v['existing_count'],1)
        self.assertEqual(self.call('list_drafts')['total'],0)
        saved=self.call('create_draft',{'name':'Test draft','recipe':self.spec})['draft']
        self.assertEqual(saved['origin'],'mcp')
        self.assertEqual(self.call('list_drafts')['drafts'][0]['origin'],'mcp')
        self.assertEqual(self.call('get_draft',{'id':saved['id']})['origin'],'mcp')
        retry=self.call('create_draft',{'name':'Test draft','recipe':self.spec})['draft']
        self.assertEqual(retry['id'],saved['id'])
        self.assertEqual(self.contexts['pc'].recipe_draft_store.list_for_user(self.user.email,False)[0]['id'],saved['id'])
        self.assertEqual(self.contexts['mobile'].recipe_draft_store.list_for_user(self.user.email,False),[])
        self.assertEqual(self.call('get_draft',{'id':saved['id']})['name'],'Test draft')
        upd=self.call('update_draft',{'name':'Edited','recipe':self.spec,'id':saved['id'],'expected_updated_at':saved['updatedAt']})['draft']
        self.assertGreater(upd['updatedAt'],saved['updatedAt'])
        self.assertEqual(upd['origin'],'mcp')
        stale=self.rpc('tools/call',{'name':'update_draft','arguments':{'name':'Stale','recipe':self.spec,'id':saved['id'],'expected_updated_at':saved['updatedAt']}}).json()['result']
        self.assertTrue(stale['isError'])
        exported=self.call('export_drafts',{'ids':[saved['id']]})
        self.assertFalse(exported['published'])
        self.assertIn('CubeWorkbench.addRecipe',exported['sourceText'])
        self.assertEqual((self.root/'pc/scripts/native.zs').read_text(),original)
        self.assertEqual(len(list((self.root/'pc/scripts').glob('*.zs'))),1)
        self.call('delete_draft',{'id':upd['id'],'expected_updated_at':upd['updatedAt']})
        self.assertEqual(self.call('list_drafts')['total'],0)

    def test_validation_rejects_bad_items_and_no_notification_side_effect(self):
        bad={**self.spec,'output_raw':'<minecraft:not_real>'}
        for spec in (bad,{**self.spec,'matrix':[[None]]},{**self.spec,'output_raw':'<minecraft:stone>; print("bad")'}):
            r=self.rpc('tools/call',{'name':'create_draft','arguments':{'name':'bad','recipe':spec}}).json()['result']
            self.assertTrue(r['isError'],r)
        r=self.client.post('/api/mcp',headers=self.headers,json={'jsonrpc':'2.0','method':'tools/call','params':{'name':'create_draft','arguments':{'name':'bad','recipe':self.spec}}})
        self.assertEqual(r.status_code,202)
        self.assertEqual(self.call('list_drafts')['total'],0)

    def test_all_station_types_and_role_revocation(self):
        for kind,n in [('ct_shaped',2),('ct_shapeless',3),('avaritia_extreme_shaped',9),('cubixcraft_shaped',9)]:
            grid=[[None]*n for _ in range(n)]
            grid[0][0]='<minecraft:iron_ingot>'
            result=self.call('validate_recipe',{'recipe_type':kind,'output_raw':'<minecraft:stone>','output_amount':3,'matrix':grid})
            self.assertEqual(result['recipe']['recipe_type'],kind)
            self.assertEqual(result['recipe']['output_amount'],3)
        self.users[7]=PublicUser(7,'tester@example.com','Tester',None,'default',False)
        self.assertEqual(self.rpc('tools/list').status_code,403)

    def test_price_never_guesses(self):
        rules=[dict(registryName='x:y',meta=0,flags=['META'],price=2),dict(registryName='x:y',meta=0,flags=['META'],price=4)]
        lookup=PriceLookup({'revision':1,'updated_at':None,'prices':rules})
        self.assertEqual(lookup.match('<x:y>')['status'],'ambiguous')
        self.assertEqual(lookup.match('<x:y:*>')['status'],'unknown')
        self.assertEqual(lookup.match('<x:unknown>')['status'],'unknown')

if __name__=='__main__':
    unittest.main()
