import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.resource_catalog import router
from app.items.item_catalog import ItemCatalogEntry
from app.services.item_price_store import ItemPriceStore, validate_rows
from app.services.manual_item_prices import ManualItemPriceStore
from app.storage.zs_storage import ZsStorage
from app.services.resource_semantics import infer, similarity, weight
from app.services.resource_mod_taxonomy import mod_profile
from app.auth.permissions import permission_for_request


def entry(raw,name,meta=0,groups=None,nbt=None):
    key=raw.split('>')[0][1:].rsplit(':',1)[0] if meta else raw.split('>')[0][1:]
    return ItemCatalogEntry(key,key,None,meta,bool(nbt),name,raw=raw,ore_groups=groups or [],nbt_raw=nbt)


class ResourceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.contexts={}
        for server in ('pc','mobile'):
            directory=self.root/server
            scripts=directory/'scripts'
            scripts.mkdir(parents=True)
            (scripts/'crafts.zs').write_text('recipes.addShaped(<mod:iron_plate>, [[<mod:iron_ingot>, <mod:unknown>]]);\nrecipes.addShaped(<mod:copper_plate>, [[<mod:copper_ingot>]]);\n')
            storage=ZsStorage(scripts); storage.scan()
            entries=[entry('<mod:iron_ingot>','Iron Ingot',groups=['ingotIron']),
                     entry('<mod:copper_ingot>','Copper Ingot',groups=['ingotCopper']),
                     entry('<mod:iron_ingot:2>','Other variant',2),
                     entry('<mod:iron_plate>','Iron Plate'),
                     entry('<mod:copper_plate>','Copper Plate'),
                     entry('<mod:unknown>','Unknown'),
                     entry('<mod:mysterious>','Mystery'),
                     entry('<mod:storage>.withTag({x:1})','Container',nbt='{x:1}'),
                     entry('<mod:storage>.withTag({x:2})','Container',nbt='{x:2}')]
            self.contexts[server]=SimpleNamespace(server_id=server,admin_data_dir=directory,storage=storage,item_catalog_service=SimpleNamespace(entries=entries))
            store=ItemPriceStore(directory)
            store.import_rows(validate_rows([dict(registryName='mod:iron_ingot',meta=0,flags=['META'],price=3),dict(registryName='mod:copper_ingot',meta=0,flags=['META'],price=5)]),'replace',0)
            ManualItemPriceStore(directory).upsert(dict(registryName='mod:copper_ingot',meta=0,flags=['META'],price=7),0,store.read())
        app=FastAPI()
        @app.middleware('http')
        async def auth(request:Request, call_next):
            role=request.headers.get('role','admin')
            if role!='none': request.state.auth_user={'role':role,'email':'test@example.com'}
            request.state.server_context=self.contexts[request.headers.get('X-Server-Id','pc')]
            return await call_next(request)
        app.include_router(router)
        self.client=TestClient(app)

    def tearDown(self):
        self.client.close()
        self.temp.cleanup()

    def profile(self,raw,server='pc'):
        response=self.client.get('/api/resource-catalog/profile',params={'raw':raw},headers={'X-Server-Id':server})
        self.assertEqual(response.status_code,200,response.text)
        return response.json()

    def test_progression_filter_and_persisted_projection(self):
        full=self.client.get('/api/resource-catalog',params={'limit':100}).json()
        counts=full['progression_counts']
        self.assertEqual(sum(counts.values()),full['coverage']['catalog_items'])
        self.assertEqual(len(full['progression_summary']['stages']),7)
        self.assertEqual({str(i) for i in range(8)},set(counts))
        for stage in range(8):
            found=self.client.get('/api/resource-catalog',params={'limit':100,'stage':stage}).json()
            self.assertEqual(found['total'],counts[str(stage)])
            self.assertTrue(all((i['progression']['stage'] or 0)==stage for i in found['items']))
        self.assertEqual(self.client.get('/api/resource-catalog',params={'stage':8}).status_code,422)
        self.assertTrue((self.root/'pc'/'resource_progression_v1.json.gz').is_file())
        profile=self.profile('<mod:iron_ingot>')
        self.assertIn('confidence',profile['global']['progression'])
        manual=self.profile('<mod:copper_ingot>')['global']['progression']
        price_evidence=next(x for x in manual['evidence'] if x['source']=='unit_price')
        self.assertEqual(price_evidence['price_status'],'manual')
        self.assertEqual(price_evidence['unit_price'],7)

    def test_exact_manual_progression_persist_revert_and_isolation(self):
        from app.services.resource_progression_index import _CACHE
        raw='<mod:storage>.withTag({x:1})'
        base=self.profile(raw)['global']['progression']
        self.assertFalse(base['manual'])
        self.assertEqual(base['revision'],0)
        self.assertEqual(base['automatic_stage'],base['stage'])
        other=self.profile('<mod:storage>.withTag({x:2})')['global']['progression']
        mobile=self.profile(raw,'mobile')['global']['progression']
        before=self.client.get('/api/resource-catalog').json()['progression_counts']
        target=7 if base['stage']!=7 else 1
        payload={'raw':raw,'expected_revision':0,'stage':target}
        path='/api/resource-catalog/progression'
        self.assertEqual(permission_for_request('PATCH',path),'recipes:edit')
        self.assertEqual(self.client.patch(path,json=payload,headers={'role':'moderator'}).status_code,403)
        for invalid in (0,8,True,'3',3.5):
            self.assertEqual(self.client.patch(path,json={**payload,'stage':invalid}).status_code,422)
        self.assertEqual(self.client.patch(path,json={**payload,'raw':'<mod:missing>'}).status_code,404)
        with patch('app.services.resource_progression_index.estimate_stage',side_effect=AssertionError('auto estimate rebuilt')):
            response=self.client.patch(path,json=payload)
            self.assertEqual(response.status_code,200,response.text)
            profile=response.json()
            assigned=profile['global']['progression']
            self.assertEqual(profile['annotation']['progression_stage'],target)
            self.assertTrue(assigned['manual'])
            self.assertEqual(assigned['revision'],1)
            self.assertEqual(assigned['stage'],target)
            self.assertEqual(assigned['automatic_stage'],base['stage'])
            self.assertFalse(assigned['verified'])
            self.assertEqual(assigned['automatic']['evidence'],base['evidence'])
            self.assertEqual(self.client.patch(path,json=payload).status_code,409)
            page=self.client.get('/api/resource-catalog',params={'stage':target}).json()
            row=next(i for i in page['items'] if i['raw']==raw)['progression']
            self.assertEqual((row['stage'],row['revision'],row['automatic_stage'],row['manual']),
                             (target,1,base['stage'],True))
            self.assertEqual(page['progression_counts'][str(target)],before[str(target)]+1)
            self.assertEqual(page['progression_summary']['manual_count'],1)
            self.assertEqual(self.profile('<mod:storage>.withTag({x:2})')['global']['progression'],other)
            self.assertEqual(self.profile(raw,'mobile')['global']['progression'],mobile)
            # Clear memory projection; persisted auto graph can still be reused.
            _CACHE.clear()
            self.assertEqual(self.profile(raw)['global']['progression']['stage'],target)
        ordinary=self.client.patch('/api/resource-catalog/annotation',json={'raw':raw,'expected_revision':1,'tags':['custom:test']})
        self.assertEqual(ordinary.status_code,200,ordinary.text)
        self.assertEqual(ordinary.json()['global']['progression']['stage'],target)
        with patch('app.services.resource_progression_index.estimate_stage',side_effect=AssertionError('auto estimate rebuilt')):
            restored=self.client.patch(path,json={'raw':raw,'expected_revision':2,'stage':None})
        self.assertEqual(restored.status_code,200,restored.text)
        after=restored.json()['global']['progression']
        self.assertFalse(after['manual'])
        self.assertEqual(after['stage'],after['automatic_stage'])
        self.assertEqual(after['revision'],3)
        self.assertEqual(restored.json()['annotation']['tags'],['custom:test'])
        self.assertEqual(self.client.get('/api/resource-catalog').json()['progression_summary']['manual_count'],0)

    def test_list_exact_variants_price_coverage_and_no_graph(self):
        with patch('app.services.resource_catalog.derived_prices_for_context',side_effect=AssertionError('graph called')):
            result=self.client.get('/api/resource-catalog',params={'tag':'form:ingot','limit':1}).json()
        self.assertEqual(result['total'],3)
        self.assertEqual(len(result['items']),1)
        matched=self.client.get('/api/resource-catalog',params=[('tags','material:copper'),('tags','form:plate')]).json()
        self.assertEqual(matched['total'],1)
        self.assertEqual(matched['items'][0]['raw'],'<mod:copper_plate>')
        both=self.client.get('/api/resource-catalog',params=[('tag','material:copper'),('tags','form:plate')]).json()
        self.assertEqual(both['total'],1)
        self.assertEqual(self.client.get('/api/resource-catalog',params=[('tags','form:ingot')]*9).status_code,422)
        self.assertEqual(self.client.get('/api/resource-catalog',params={'limit':101}).status_code,422)
        self.assertEqual(self.client.get('/api/resource-catalog/profile',params={'raw':'<mod:iron_ingot:1>'}).status_code,404)
        self.assertEqual(self.client.get('/api/resource-catalog/profile',params={'raw':'<mod:storage>'}).status_code,404)
        direct=self.profile('<mod:iron_ingot>')
        self.assertEqual(direct['local']['price']['status'],'installed')
        self.assertEqual(direct['global']['vector']['material:iron'],2.0)
        self.assertEqual(set(direct['global']['vector']),set(direct['global']['tags']))
        self.assertNotIn('price',direct['global']['vector'])
        self.assertEqual(direct['local']['recipe_counts']['used'],1)
        self.assertIn('role:recipe_ingredient',direct['global']['vector'])
        self.assertEqual(direct['global']['accessibility']['tier'],'ingredient')
        self.assertEqual(result['coverage']['fields']['accessibility'],5)
        self.assertEqual(direct['local']['usage_by_mod'],[{'mod':'mod','count':1}])
        self.assertEqual(self.profile('<mod:copper_ingot>')['local']['price']['status'],'manual')
        self.assertEqual(self.profile('<mod:iron_ingot:2>')['local']['price']['status'],'unknown')
        partial=self.profile('<mod:iron_plate>')
        self.assertEqual(partial['local']['price']['status'],'derived_partial')
        self.assertEqual(partial['local']['price']['price'],3)
        complete=self.profile('<mod:copper_plate>')
        self.assertEqual(complete['local']['price']['status'],'derived')
        self.assertEqual(complete['local']['price']['price'],7)
        self.assertEqual(complete['local']['produced_by'][0]['output_amount'],1)
        self.assertEqual(complete['local']['production_by_station'],[{'station':'inventory','count':1}])
        self.assertIsNone(self.profile('<mod:mysterious>')['global']['rarity'])

    def test_annotation_conflict_permission_server_and_nbt_isolation(self):
        self.assertEqual(permission_for_request('PATCH','/api/resource-catalog/annotation'),'recipes:edit')
        payload={'raw':'<mod:storage>.withTag({x:1})','expected_revision':0,'tags':['custom:test'],'purpose':'Use in tests','local_notes':'Notes','rarity':'custom rare','color':'purple','form':None}
        self.assertEqual(self.client.patch('/api/resource-catalog/annotation',json=payload,headers={'role':'moderator'}).status_code,403)
        self.assertEqual(self.client.get('/api/resource-catalog',headers={'role':'none'}).status_code,401)
        response=self.client.patch('/api/resource-catalog/annotation',json=payload)
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['annotation']['revision'],1)
        self.assertEqual(response.json()['global']['rarity'],'custom rare')
        self.assertIn('rarity:custom rare',response.json()['global']['vector'])
        self.assertEqual(response.json()['global']['provenance']['rarity'],'manual annotation')
        self.assertEqual(self.client.patch('/api/resource-catalog/annotation',json=payload).status_code,409)
        self.assertEqual(self.profile('<mod:storage>.withTag({x:2})')['annotation']['revision'],0)
        self.assertEqual(self.profile('<mod:storage>.withTag({x:1})','mobile')['annotation']['revision'],0)

    def test_unique_case_fallback_and_exact_collision_preserves_variant(self):
        context=self.contexts['pc']
        path=self.root/'pc'/'scripts'/'crafts.zs'
        path.write_text('recipes.addShaped(<MOD:iron_plate>, [[<MOD:iron_ingot>]]);\n')
        context.storage.scan()
        profile=self.profile('<MOD:iron_plate>')
        self.assertEqual(profile['item']['raw'],'<mod:iron_plate>')
        self.assertEqual(profile['local']['recipe_counts']['produced'],1)
        self.assertEqual(profile['local']['price']['status'],'derived')
        self.assertEqual(self.profile('<MOD:iron_ingot>')['local']['recipe_counts']['used'],1)
        self.assertEqual(self.profile('<MOD:storage>.withTag({ x : 1 })')['item']['raw'],'<mod:storage>.withTag({x:1})')
        self.assertEqual(self.client.get('/api/resource-catalog/profile',params={'raw':'<MOD:storage>.withTag({x:3})'}).status_code,404)
        # Replacing catalogue snapshot simulates a rescan with a real case-collision.
        context.item_catalog_service.entries=[*context.item_catalog_service.entries,entry('<MOD:iron_plate>','Separate variant')]
        self.assertEqual(self.client.get('/api/resource-catalog/profile',params={'raw':'<MoD:iron_plate>'}).status_code,404)
        self.assertEqual(self.profile('<MOD:iron_plate>')['item']['name'],'Separate variant')
        self.assertEqual(self.profile('<mod:iron_plate>')['local']['recipe_counts']['produced'],0)

    def test_curated_mod_context_and_weak_similarity(self):
        context=self.contexts['pc']
        context.item_catalog_service.entries=[
            entry('<Forestry:bee>','Bee'), entry('<ExtraBees:bee>','Bee'),
            entry('<ic2_energistics:storage>','Material'), entry('<IC2:other>','Other'),
            entry('<appliedenergistics2:other>','Other'), entry('<emg:other>','Other'),
        ]
        result=self.client.get('/api/resource-catalog',params={'domain':'bees','family':'forestry'}).json()
        self.assertEqual(result['total'],2)
        self.assertEqual(result['domains'],[{'id':'bees','count':2},{'id':'technology','count':3},{'id':'unknown','count':1}])
        self.assertEqual(result['families'],[{'id':'ae2','count':2},{'id':'forestry','count':2},{'id':'ic2','count':1},{'id':'unknown','count':1}])
        self.assertEqual(result['items'][0]['mod'],'Forestry')
        profiles={row['id']:row for row in result['mods']}
        self.assertEqual(profiles['ExtraBees']['parent_mods'],['Forestry'])
        self.assertEqual(profiles['ExtraBees']['relation'],'addon')
        self.assertIn('ExtraBees',profiles['Forestry']['related_mods'])
        self.assertEqual(profiles['emg']['source'],'unknown')
        self.assertIsNone(profiles['emg']['domain'])
        unknown=self.client.get('/api/resource-catalog',params={'domain':'unknown','family':'unknown'}).json()
        self.assertEqual(unknown['total'],1)
        self.assertEqual(unknown['items'][0]['mod'],'emg')
        profile=self.profile('<ic2_energistics:storage>')['item']['mod_profile']
        self.assertEqual(profile['relation'],'companion')
        self.assertEqual(profile['parent_mods'],[])
        self.assertEqual(set(profile['related_mods']),{'appliedenergistics2','IC2'})
        self.assertEqual(mod_profile('FORESTRY')['family'],'forestry')
        self.assertLess(weight('domain:technology'),weight('mod_family:ae2'))
        self.assertLess(weight('mod_family:ae2'),weight('material:iron'))
        self.assertEqual(similarity(['domain:technology','mod_family:ae2'],['domain:technology','mod_family:ae2'])[0],0.15)
        nearby=self.client.get('/api/resource-catalog/similar',params={'raw':'<ic2_energistics:storage>'}).json()
        self.assertNotIn('appliedenergistics2',[row['mod'] for row in nearby['items']])
        self.assertFalse(any(set(row['shared_tags']) <= {'domain:technology','mod_family:ae2'} for row in nearby['items']))

    def test_visual_mode_matches_icon_shades_across_item_categories(self):
        context=self.contexts['pc']
        context.item_catalog_service.entries=[entry('<mod:iron_plate>','Iron Plate'),entry('<mod:chest>','Chest'),entry('<mod:iron_ingot>','Iron Ingot')]
        red={'source':'nei_icon_fallback','palette':[{'color':'red','shade':'dark_red','hex':'#9d0202','share':.8},{'color':'black','shade':'black','hex':'#111111','share':.2}]}
        blue={'source':'nei_icon_fallback','palette':[{'color':'blue','shade':'dark_blue','hex':'#1010aa','share':1}]}
        observations={'<mod:iron_plate>':red,'<mod:chest>':red,'<mod:iron_ingot>':blue}
        with patch('app.services.resource_icon_enrichment.resource_icon_observations',return_value=(observations,{'status':'complete','processed':3,'total':3,'fallback':3,'observed':0})):
            profile=self.profile('<mod:iron_plate>')
            self.assertIn('display_shade:dark_red',profile['global']['vector'])
            visual=self.client.get('/api/resource-catalog/similar',params={'raw':'<mod:iron_plate>','mode':'visual'}).json()
            self.assertEqual(visual['mode'],'visual')
            self.assertEqual(visual['items'][0]['raw'],'<mod:chest>')
            self.assertAlmostEqual(visual['items'][0]['score'],1)
            semantic=self.client.get('/api/resource-catalog/similar',params={'raw':'<mod:iron_plate>'}).json()
            self.assertNotIn('<mod:chest>',[item['raw'] for item in semantic['items']])
            result=self.client.get('/api/resource-catalog',params={'tag':'display_shade:dark_red'}).json()
            self.assertEqual(result['total'],2)
            self.assertEqual(result['coverage']['fields']['display_palette'],3)

    def test_cubix_mining_rig_neighbours_not_armor(self):
        context=self.contexts['pc']
        context.item_catalog_service.entries=[
            entry('<cubix_crypto:mining_rig_4_core>','Воздушный риг x4'),
            entry('<cubix_crypto:immersion_mining_rig_6_core>','Погруженный риг x6'),
            entry('<cubix_crypto:asic_1_core>','Cbxminer C360'),
            entry('<cubix_crypto:oil_rig_core>','Нефтяная вышка'),
            entry('<cubix:boots>','Ботинки новичка'),
            entry('<cubix:sword>','Меч новичка'),
        ]
        profile=self.profile('<cubix_crypto:mining_rig_4_core>')
        self.assertIn('role:crypto_mining',profile['global']['vector'])
        self.assertEqual(profile['global']['form'],'mining_rig')
        self.assertIsNone(profile['global']['rarity'])
        nearby=self.client.get('/api/resource-catalog/similar',params={'raw':'<cubix_crypto:mining_rig_4_core>'}).json()
        identities=[row['raw'] for row in nearby['items']]
        self.assertEqual(identities[0],'<cubix_crypto:immersion_mining_rig_6_core>')
        self.assertIn('<cubix_crypto:asic_1_core>',identities)
        self.assertNotIn('<cubix:boots>',identities)
        self.assertNotIn('<cubix:sword>',identities)

    def test_live_copper_plate_context_disambiguation(self):
        armor=infer(entry('<ThermalFoundation:armor.plateCopper>','Медная кираса'))
        self.assertIn('role:armor',armor['tags'])
        self.assertNotIn('form:plate',armor['tags'])
        self.assertNotIn('role:crafting_material',armor['tags'])
        slab=infer(entry('<ImmersiveEngineering:storageSlab>','Медная плита'))
        self.assertIn('form:slab',slab['tags'])
        self.assertNotIn('form:plate',slab['tags'])
        head=infer(entry('<TConstruct:excavatorHead:13>','Медная пластина копалки',13))
        self.assertIn('role:tool_component',head['tags'])
        self.assertNotIn('form:plate',head['tags'])
        actual=infer(entry('<IC2:itemDensePlates>','Плотная медная пластина'))
        self.assertIn('form:plate',actual['tags'])
        self.assertIn('material:copper',actual['tags'])

    def test_lexical_similarity_no_rarity_color_claims(self):
        unknown=infer(entry('<mod:unexplained>','Unexplained'))
        self.assertEqual(unknown['tags'],[])
        self.assertIsNone(unknown['material'])
        self.assertIsNone(unknown['rarity'])
        iron=infer(entry('<mod:iron_ingot>','Iron Ingot',groups=['ingotIron']))
        self.assertEqual(iron['material'],'iron')
        self.assertEqual(iron['colors'],[])
        self.assertGreater(similarity(iron['tags'],['form:ingot'])[0],0)
        similar=self.client.get('/api/resource-catalog/similar',params={'raw':'<mod:iron_ingot>'}).json()
        self.assertTrue(similar['items'])
        self.assertTrue(similar['items'][0]['shared_tags'])
        self.assertNotIn('<mod:iron_ingot>',[x['raw'] for x in similar['items']])

if __name__=='__main__': unittest.main()
