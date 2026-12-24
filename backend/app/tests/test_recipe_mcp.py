import json
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.routes import serialize_recipe, _recipe_browse_station
from app.api.bestiary_drafts import router as bestiary_rest_router
from app.auth.service import AuthService, PublicUser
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
        # MCP tests use a deterministic icon snapshot; asynchronous atlas
        # construction is covered independently in test_resource_icon_enrichment.
        # Avoid creating checkpoints after TemporaryDirectory teardown.
        icon_snapshot=patch('app.services.resource_catalog.ResourceCatalog._icon_snapshot',
                            return_value=({}, {'status':'complete'}))
        icon_snapshot.start()
        self.addCleanup(icon_snapshot.stop)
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
        self.auth_service=AuthService(f'sqlite:///{self.root/"auth.db"}')
        self.auth_service.get_user=self.users.get
        app.include_router(make_mcp_router(SimpleNamespace(get_context=self.contexts.get),self.auth_service,
           SimpleNamespace(is_allowed=lambda user: True),self.root,serialize_recipe,_recipe_browse_station,[]))
        app.include_router(bestiary_rest_router)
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

    def test_mcp_cold_start_recovers_without_browser_login(self):
        # Model the process starting before the sleeping DB has woken.
        original_factory=self.auth_service._session_factory
        with patch('app.auth.service.monotonic', return_value=10) as clock, patch(
            'app.auth.service.build_session_factory', side_effect=[ConnectionError('private-host'),original_factory]
        ) as connect:
            self.auth_service._session_factory=None
            self.auth_service._retry_after=0
            self.auth_service.ensure_connected()
            self.assertEqual(connect.call_count,1)
            def wait(seconds):
                self.assertEqual(seconds,5)
                clock.return_value=15
            with patch('app.auth.service.sleep',side_effect=wait) as sleeper:
                self.assertEqual(self.rpc('initialize',headers={}).status_code,401)
                self.assertEqual(self.rpc('initialize',headers={'Authorization':'Bearer invalid'}).status_code,401)
                self.assertEqual(connect.call_count,1)
                sleeper.assert_not_called()
                self.assertEqual(self.rpc('initialize').status_code,200)
                sleeper.assert_called_once_with(5)
                self.assertEqual(connect.call_count,2)
            self.assertEqual(self.call('get_context')['server_id'],'pc')
            self.assertEqual(connect.call_count,2)

    def test_mcp_still_returns_503_if_database_remains_unavailable(self):
        with patch('app.auth.service.monotonic',return_value=10) as clock, patch(
            'app.auth.service.build_session_factory',side_effect=ConnectionError('private-host')
        ) as connect:
            self.auth_service._session_factory=None
            self.auth_service._retry_after=0
            self.auth_service.ensure_connected()
            with patch('app.auth.service.sleep',side_effect=lambda seconds: setattr(clock,'return_value',15)):
                response=self.rpc('initialize')
            self.assertEqual(response.status_code,503)
            self.assertEqual(connect.call_count,2)
            self.assertNotIn('private-host',response.text)

    def test_mcp_invalid_configuration_remains_closed(self):
        self.auth_service.configuration_error='missing secret'
        with patch('app.auth.service.build_session_factory') as connect:
            result=self.rpc('initialize')
            self.assertEqual(result.status_code,503)
            connect.assert_not_called()

    def test_bestiary_mcp_rest_lossless_shared_storage_and_links(self):
        source = '\ufeff// A 🚀\r\nBestiary.addMob("a", "b", "Zombie");\r\n  '
        rest_headers = {'test-session':'7','X-Server-Id':'pc'}
        original = (self.root/'pc/scripts/native.zs').read_bytes()
        with patch.dict(os.environ, {'FRONTEND_PUBLIC_URL':'https://cubix-recipe.example.test/'}):
            created = self.call('create_bestiary_draft', {'filename':'Field guide.zs','source':source})
            self.assertEqual(created['source'].encode('utf-8'), source.encode('utf-8'))
            self.assertEqual(created['revision'], 1)
            path = '/?workspace=bestiary&server=pc&draft=' + created['id']
            self.assertEqual(created['view_path'], path)
            self.assertEqual(created['edit_path'], path+'&mode=edit')
            self.assertEqual(created['view_url'], 'https://cubix-recipe.example.test'+path)
            self.assertEqual(created['edit_url'], 'https://cubix-recipe.example.test'+path+'&mode=edit')
            self.assertEqual(created['server_id'],'pc')
            rest = self.client.get('/api/bestiary-drafts/'+created['id'],headers=rest_headers).json()
            self.assertEqual(rest['source'],source)
            self.assertEqual(rest['revision'],1)
            self.assertEqual(self.call('get_bestiary_draft',{'id':created['id']}),created)
            listed=self.call('list_bestiary_drafts')['drafts']
            self.assertEqual(len(listed),1)
            self.assertNotIn('source',listed[0])
            self.assertEqual(listed[0]['view_url'],created['view_url'])
            updated=self.call('update_bestiary_draft', {
                'id':created['id'],'filename':'Changed.zs','source':source+'\n','revision':1})
            self.assertEqual(updated['revision'],2)
            self.assertEqual(updated['source'],source+'\n')
            rest=self.client.get('/api/bestiary-drafts/'+created['id'],headers=rest_headers).json()
            self.assertEqual(rest['source'],updated['source'])
            # REST writes are immediately visible through the same MCP key.
            second=self.client.post('/api/bestiary-drafts',headers=rest_headers,json={
                'filename':'From browser.zs','source':'  untouched\r\n'}).json()
            self.assertEqual(self.call('get_bestiary_draft',{'id':second['id']})['source'],'  untouched\r\n')
        with patch.dict(os.environ, {'FRONTEND_PUBLIC_URL':'https://user:pass@untrusted.example/path'}):
            item=self.call('get_bestiary_draft',{'id':created['id']})
            self.assertIsNone(item['view_url'])
            self.assertIsNone(item['edit_url'])
            self.assertEqual(item['view_path'],path)
        with patch.dict(os.environ, {'FRONTEND_PUBLIC_URL':''}):
            self.assertIsNone(self.call('get_bestiary_draft',{'id':created['id']})['view_url'])
        self.assertEqual((self.root/'pc/scripts/native.zs').read_bytes(),original)

    def test_bestiary_mcp_owner_and_server_isolation_strict_validation_and_no_delete(self):
        source = ' // do not execute Bestiary.remove("section/mobs"); '
        create={'filename':'Private.zs','source':source}
        def rpc_tool(name,args,headers=None):
            return self.rpc('tools/call',{'name':name,'arguments':args},headers=headers)
        self.assertEqual(rpc_tool('create_bestiary_draft',create,headers={}).status_code,401)
        created=self.call('create_bestiary_draft',create)
        tools=self.rpc('tools/list').json()['result']['tools']
        names={tool['name'] for tool in tools}
        self.assertNotIn('delete_bestiary_draft',names)
        self.assertNotIn('publish_bestiary_draft',names)
        self.assertTrue({'list_bestiary_drafts','get_bestiary_draft','create_bestiary_draft','update_bestiary_draft'}<=names)
        for owner,server in ((8,'pc'),(7,'mobile')):
            token=self.client.post('/api/mcp/keys',headers={'test-session':str(owner),'X-Server-Id':server},json={'label':'scope','days':30}).json()['token']
            headers={'Authorization':'Bearer '+token}
            result=rpc_tool('list_bestiary_drafts',{},headers=headers).json()['result']
            self.assertEqual(result['structuredContent']['drafts'],[])
            for name,args in [
                ('get_bestiary_draft',{'id':created['id']}),
                ('update_bestiary_draft',{'id':created['id'],**create,'revision':1}),
            ]:
                self.assertTrue(rpc_tool(name,args,headers=headers).json()['result']['isError'])
        self.assertEqual(rpc_tool('get_bestiary_draft',{'id':created['id']},headers={**self.headers,'X-Server-Id':'mobile'}).status_code,403)
        for name,args in [
            ('get_bestiary_draft',{'id':'../scripts/native.zs'}),
            ('get_bestiary_draft',{'id':created['id'],'server_id':'mobile'}),
            ('update_bestiary_draft',{'id':created['id'],**create,'revision':True}),
            ('update_bestiary_draft',{'id':created['id'],**create,'revision':'1'}),
            ('update_bestiary_draft',{'id':created['id'],**create,'revision':999}),
            ('create_bestiary_draft',{'filename':'../private.zs','source':source}),
            ('create_bestiary_draft',{**create,'owner':8}),
            ('create_bestiary_draft',{'filename':'Private.zs','source':42}),
            ('delete_bestiary_draft',{'id':created['id'],'revision':1}),
        ]:
            with self.subTest(name=name,args=args):
                self.assertTrue(rpc_tool(name,args).json()['result']['isError'])
        self.assertEqual(rpc_tool('create_bestiary_draft',{'filename':'huge.zs','source':'x'*(512*1024)}).status_code,413)
        self.assertEqual(self.call('get_bestiary_draft',{'id':created['id']})['source'],source)
        self.users[7]=self.user.__class__(7,self.user.email,None,None,'default',False)
        self.assertEqual(rpc_tool('list_bestiary_drafts',{}).status_code,403)

    def test_bestiary_mcp_persistent_server_guard(self):
        # The key storage remains on the simulated volume, but the selected
        # server's Bestiary store is outside it. Both REST/MCP must fail closed.
        with tempfile.TemporaryDirectory() as external:
            self.contexts['pc'].admin_data_dir=Path(external)
            with patch.dict(os.environ, {'RAILWAY_PROJECT_ID':'testing','RAILWAY_VOLUME_MOUNT_PATH':str(self.root)}):
                result=self.rpc('tools/call',{'name':'create_bestiary_draft','arguments':{
                    'filename':'book.zs','source':'no write'}})
                self.assertEqual(result.status_code,200)
                self.assertTrue(result.json()['result']['isError'])
                rest=self.client.post('/api/bestiary-drafts',headers={'test-session':'7','X-Server-Id':'pc'},json={
                    'filename':'book.zs','source':'no write'})
                self.assertEqual(rest.status_code,503)
                self.assertFalse((Path(external)/'bestiary_drafts').exists())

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
        self.assertEqual(rules['generation']['hypercube']['min_occupied'],50)
        self.assertEqual(rules['generation']['hypercube']['default_occupied'],54)
        self.assertEqual(review['generation']['density']['occupied'],1)
        self.assertFalse(review['generation']['passes_generation_constraints'])
        preserved=self.call('review_recipe_design',{**self.spec,'generation_mode':'preserve'})
        self.assertFalse(preserved['generation']['policy_applies'])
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
        self.assertEqual(len(tools),38)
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
        saved=self.call('create_draft',{'name':'Test draft','recipe':self.spec,'generation_mode':'preserve'})['draft']
        self.assertEqual(saved['origin'],'mcp')
        self.assertEqual(self.call('list_drafts')['drafts'][0]['origin'],'mcp')
        self.assertEqual(self.call('get_draft',{'id':saved['id']})['origin'],'mcp')
        retry=self.call('create_draft',{'name':'Test draft','recipe':self.spec,'generation_mode':'preserve'})['draft']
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

    def test_draft_alternatives_mcp_same_authoritative_export_and_revision(self):
        original=(self.root/'pc/scripts/native.zs').read_text()
        saved=self.call('create_draft',{'name':'Removal test','recipe':self.spec,'generation_mode':'preserve'})['draft']
        result=self.call('get_draft_alternatives',{'id':saved['id']})
        self.assertEqual(result['excluded_ids'],[]);row=result['rows'][0]
        self.assertTrue(row['removable']);self.assertEqual(row['scope'],'exact_matrix')
        updated=self.call('update_draft_alternatives',{'id':saved['id'],'expected_updated_at':saved['updatedAt'],'excluded_ids':[row['id']]})['template']
        self.assertEqual(updated['sourceText'],saved['sourceText'])
        denied=self.rpc('tools/call',{'name':'export_drafts','arguments':{'ids':[saved['id']]}}).json()['result']
        self.assertTrue(denied['isError'])
        out=self.call('export_drafts',{'ids':[saved['id']],'expected_updated_at':{saved['id']:updated['updatedAt']}})
        self.assertEqual(out['removal_count'],1);self.assertTrue(out['sourceText'].startswith('recipes.removeShaped(<minecraft:stone:0>, [[<minecraft:iron_ingot:0>]]);'))
        self.assertIn('CubeWorkbench.addRecipe',out['sourceText'])
        self.assertEqual((self.root/'pc/scripts/native.zs').read_text(),original)

    def test_design_mcp_face_palettes_and_mismatch_preserve_economy_and_hidden_unknown(self):
        from app.services.resource_icon_semantics import summarize_pixels
        from app.services.resource_icon_faces import VISIBLE_PLANES
        def swatch(rgb):
            return summarize_pixels(4,4,[bytes((*rgb,255))*4]*4)
        purple=swatch((195,40,230))
        cyan=swatch((20,218,230))
        gold=swatch((220,165,25))
        panel={**purple,'source':'nei_icon_fallback','icon_binding':'legacy_display_fallback',
               'display_registry':'example:solar','display_meta':0,
               'visible_planes':{'confidence':'approximate_medium','silhouette_fit':.97,'sample_step':1,
                   'faces':{name:{'palette':p['palette'],'other_share':0.,'pixel_samples':100}
                            for name,p in zip(VISIBLE_PLANES,(purple,gold,gold))}}}
        service=self.contexts['pc'].item_catalog_service
        service.entries=[*service.entries,ItemCatalogEntry('example:solar','example:solar',1815,0,False,'Solar Panel',raw='<example:solar>')]
        observations={'<example:solar>':panel,'<minecraft:iron_ingot>':cyan,'<minecraft:gold_ingot>':gold}
        with patch('app.services.resource_catalog.ResourceCatalog._icon_snapshot',return_value=(observations,{'status':'complete'})):
            rules=self.call('get_recipe_design_rules',{'raw':'<example:solar>','station':'hypercube'})
            self.assertTrue(rules['face_colors']['usable_for_review'])
            self.assertEqual(rules['face_colors']['binding'],'same_meta_display_fallback')
            spec={**self.spec,'output_raw':'<example:solar>','output_amount':1,
                  'matrix':[['<minecraft:gold_ingot>']*3 for _ in range(18)]}
            for r in range(12,15):spec['matrix'][r]=['<minecraft:iron_ingot>']*3
            review=self.call('review_recipe_design',spec)
            self.assertEqual(review['face_colors']['face_reviews']['top']['low_overlap_cells'],9)
            self.assertEqual(review['face_colors']['face_reviews']['bottom']['status'],'unobserved')
            self.assertEqual(review['face_colors']['face_reviews']['back']['compared_cells'],0)
            self.assertTrue(review['generation']['passes_generation_constraints'])
            self.assertIn('unit_cost',review['economy'])
            self.assertEqual(self.call('list_drafts')['total'],0)

    def test_recipe_design_station_fit_uses_exact_legacy_catalogue_hint(self):
        service=self.contexts['pc'].item_catalog_service
        service.entries=[*service.entries,
            ItemCatalogEntry('example:machine','example:machine',6196,0,False,'Machine',raw='<example:machine>'),
            ItemCatalogEntry('example:solar','example:solar',1814,0,False,'Solar Panel',raw='<example:solar>')]
        portable=self.call('get_recipe_design_rules',{'raw':'<example:machine>'})['generation']['station_suitability']
        solar=self.call('get_recipe_design_rules',{'raw':'<example:solar>'})['generation']['station_suitability']
        self.assertEqual(portable['shape_evidence']['legacy_id'],6196)
        self.assertEqual(portable['fit'],'prefer_2d')
        self.assertEqual(solar['shape_evidence']['legacy_id_hint'],'likely_block_slot')
        self.assertIn(solar['fit'],('prefer_hypercube','candidate'))
        self.assertIn('heuristic',solar['shape_evidence']['scope'])

    def test_generated_draft_density_enforced_at_mcp_write_boundary(self):
        def create(name, recipe, **extra):
            return self.rpc('tools/call',{'name':'create_draft','arguments':{
                'name':name,'recipe':recipe,**extra}}).json()['result']
        sparse=create('Sparse generated',self.spec)
        self.assertTrue(sparse['isError'])
        self.assertIn('50–54',repr(sparse))
        self.assertEqual(self.call('list_drafts')['total'],0)
        dense={**self.spec,'matrix':[['<minecraft:iron_ingot>']*3 for _ in range(18)]}
        d=create('Full generated',dense)
        self.assertFalse(d.get('isError'),d)
        self.assertEqual(d['structuredContent']['generation']['density']['occupied'],54)
        dense['matrix'][13][1]=None
        dense['matrix'][16][1]=None
        ports=[{'face':'top','row':1,'column':1,'purpose':'input','reason':'Conceptual resource inlet.'},
               {'face':'bottom','row':1,'column':1,'purpose':'output','reason':'Conceptual resource outlet.'}]
        self.assertTrue(create('Unexplained openings',dense)['isError'])
        saved=create('Documented openings',dense,functional_openings=ports)
        self.assertFalse(saved.get('isError'),saved)
        result=saved['structuredContent']
        self.assertEqual(result['generation']['density']['empty'],2)
        self.assertEqual(len(result['generation']['density']['functional_openings']),2)
        draft=result['draft']
        update={'name':'Regenerated','recipe':self.spec,'id':draft['id'],'expected_updated_at':draft['updatedAt']}
        failed=self.rpc('tools/call',{'name':'update_draft','arguments':{**update,'generation_mode':'generated'}}).json()['result']
        self.assertTrue(failed['isError'])
        self.assertEqual(self.call('get_draft',{'id':draft['id']})['updatedAt'],draft['updatedAt'])
        # Ordinary edits and exports retain their exact legacy grid.
        edited=self.call('update_draft',update)['draft']
        self.assertEqual(edited['name'],'Regenerated')
        self.assertEqual(self.call('list_drafts')['total'],2)
        self.assertIn('CubeWorkbench',self.call('export_drafts',{'ids':[draft['id']]})['sourceText'])

    def test_dependency_generation_rejects_indexed_and_fresh_owned_draft_cycles(self):
        def spec(output,ingredient):
            return {'recipe_type':'ct_shaped','output_raw':output,'output_amount':1,'matrix':[[ingredient]]}
        iron='<minecraft:iron_ingot>';stone='<minecraft:stone>';gold='<minecraft:gold_ingot>'
        def create(name,recipe,**extra):
            return self.rpc('tools/call',{'name':'create_draft','arguments':{
                'name':name,'recipe':recipe,**extra}}).json()['result']
        direct=spec(iron,iron)
        review=self.call('review_recipe_design',direct)
        self.assertEqual(review['dependencies']['cycles'][0]['items'],[iron,iron])
        self.assertFalse(review['generation']['passes_generation_constraints'])
        self.assertTrue(create('direct',direct)['isError'])
        circular=spec(iron,stone)
        review=self.call('review_recipe_design',circular)
        self.assertEqual(review['dependencies']['cycles'][0]['items'],[iron,stone,iron])
        self.assertTrue(create('indexed cycle',circular)['isError'])
        self.assertEqual(self.call('list_drafts')['total'],0)
        first=self.call('create_draft',{'name':'Owned path','recipe':spec(gold,stone)})['draft']
        indirect=spec(iron,gold)
        review=self.call('review_recipe_design',indirect)
        self.assertEqual(review['dependencies']['cycles'][0]['items'],[iron,gold,stone,iron])
        self.assertTrue(create('across draft',indirect)['isError'])
        # Changing an existing draft's output replaces rather than adds its
        # old dependency edge. Preview excludes the exact owned record only.
        preview=self.call('review_recipe_design',{**indirect,'existing_draft_id':first['id']})
        self.assertEqual(preview['dependencies']['status'],'no_confirmed_cycle')
        updated=self.call('update_draft',{'id':first['id'],'expected_updated_at':first['updatedAt'],
            'name':'Regenerated','recipe':indirect,'generation_mode':'generated'})['draft']
        self.assertEqual(updated['outputRaw'],iron)
        self.assertTrue(create('reverse',spec(gold,iron))['isError'])
        # Exact preserved manual/reversible recipe is legal and never changes
        # an active script; generated mode is the only enforced boundary.
        manual=create('explicit manual',circular,generation_mode='preserve')
        self.assertFalse(manual.get('isError'),manual)
        self.assertEqual(self.call('list_drafts')['total'],2)
        self.assertEqual((self.root/'pc/scripts/native.zs').read_text(),
                         'recipes.addShaped(<minecraft:stone>, [[<minecraft:iron_ingot>]]);\n')

    def test_dependency_cache_updates_for_new_snapshot_detail_and_script_revision(self):
        iron='<minecraft:iron_ingot>';stone='<minecraft:stone>';gold='<minecraft:gold_ingot>'
        request={'recipe_type':'ct_shaped','output_raw':iron,'matrix':[[gold]]}
        empty=self.call('review_recipe_design',request)['dependencies']
        self.assertEqual(empty['status'],'no_confirmed_cycle')
        stack={'delegate':'minecraft:gold_ingot','damage':0,'count':1}
        summary={'id':'gold-route','source':'minecraft:crafting','type':'crafting','layout':'shaped',
                 'handlerClass':'RawHandler','station':'minecraft:crafting_table','result':stack,
                 'outputs':[{'stack':stack,'chance':1.0}],'detailsAvailable':True}
        self.call('sync_server_recipe_batch',{'run_id':'dep-current','source':'minecraft:crafting',
            'observed_at':'2026-12-24T00:00:00Z','expected_total':1,'offset':0,'recipes':[summary]})
        self.call('finalize_server_recipe_snapshot',{'run_id':'dep-current'})
        pending=self.call('review_recipe_design',request)['dependencies']
        self.assertEqual(pending['status'],'no_confirmed_cycle')
        self.assertEqual(pending['coverage']['server_summary_only_outputs'],1)
        detail={**summary,'width':1,'height':1,'ingredients':[{'consumed':True,
            'alternatives':[{'delegate':'minecraft:iron_ingot','damage':0,'count':1}]}]}
        self.call('sync_server_recipe_details',{'run_id':'dep-current','recipes':[detail]})
        fresh=self.call('review_recipe_design',request)['dependencies']
        self.assertEqual(fresh['cycles'][0]['items'],[iron,gold,iron])
        self.assertEqual(fresh['cycles'][0]['edges'][1]['source'],'server_details')
        self.assertEqual(fresh['cycles'][0]['edges'][1]['recipe_id'],'gold-route')
        # Script revision invalidation without a server snapshot change.
        gold_from_stone={'recipe_type':'ct_shaped','output_raw':gold,'matrix':[[stone]]}
        self.assertEqual(self.call('review_recipe_design',gold_from_stone)['dependencies']['status'],'no_confirmed_cycle')
        path=self.root/'pc/scripts/native.zs'
        path.write_text(path.read_text()+'recipes.addShaped(<minecraft:stone>, [[<minecraft:gold_ingot>]]);\n')
        self.contexts['pc'].storage.scan()
        fresh=self.call('review_recipe_design',gold_from_stone)['dependencies']
        self.assertEqual(fresh['cycles'][0]['items'],[gold,stone,gold])
        self.assertEqual(fresh['cycles'][0]['edges'][1]['source'],'indexed_scripts')

    def test_dependency_graph_checks_normalized_energy_wildcard(self):
        raw='<minecraft:iron_ingot>'
        # Export normalization strips mutable charge and emits wildcard; the
        # exact output is therefore a supported self option in the actual grid.
        spec={'recipe_type':'ct_shaped','output_raw':raw,
              'matrix':[[raw+'.withTag({charge:100})']]}
        result=self.call('review_recipe_design',spec)
        self.assertEqual(result['dependencies']['cycles'][0]['items'],[raw,raw])
        self.assertFalse(result['generation']['passes_generation_constraints'])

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
