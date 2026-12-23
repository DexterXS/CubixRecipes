import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from app.api.server_recipes import router
from app.services.server_recipe_catalog import ServerRecipeCatalog
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore,SnapshotConflict
from app.storage.zs_storage import ZsStorage
from app.items.item_catalog import ItemCatalogEntry


def summary(id='recipe-one',delegate='minecraft:stone',count=1,damage=0,available=True):
    stack={'delegate':delegate,'count':count,'damage':damage,'tag':{'compressedNbt':'raw-preserved'}}
    return {'id':id,'source':'minecraft:crafting','type':'crafting','layout':'shaped','handlerClass':'RawHandler',
            'station':'minecraft:crafting_table','result':stack,'outputs':[{'stack':stack,'chance':1.0}],'detailsAvailable':available}


def detail(row,index):
    return {**row,'sourceIndex':index,'width':1,'height':1,'mirrored':True,'ingredients':[
        {'alternatives':[{'delegate':'minecraft:dirt','count':1,'damage':0}], 'fluidAlternatives':[],'consumed':True}], 'conditions':{}}


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.contexts={}
        for name in ('pc','mobile'):
            path=self.root/name
            scripts=path/'scripts'
            scripts.mkdir(parents=True)
            (scripts/'site-only.zs').write_text('recipes.addShaped(<minecraft:stone>, [[<minecraft:iron_ingot>]]);\nrecipes.addShaped(<minecraft:diamond>, [[<minecraft:iron_ingot>]]);\n')
            storage=ZsStorage(scripts); storage.scan()
            self.contexts[name]=SimpleNamespace(server_id=name,admin_data_dir=path,storage=storage,item_catalog_service=SimpleNamespace(entries=[ItemCatalogEntry('minecraft:stone','minecraft:stone',1,0,False,'Камень',display_en='Stone')]))
        self.store=ServerRecipeSnapshotStore(self.root/'pc')
        app=FastAPI()
        @app.middleware('http')
        async def auth(request:Request,call_next):
            if request.headers.get('role','admin')!='none':
                request.state.auth_user={'role':'admin','email':'test@example.com'}
            request.state.server_context=self.contexts[request.headers.get('X-Server-Id','pc')]
            return await call_next(request)
        app.include_router(router)
        self.client=TestClient(app)
        self.when='2026-12-23T07:00:00Z'

    def tearDown(self):
        self.client.close();self.temp.cleanup()

    def append(self,run='snapshot-one',offset=0,rows=None,total=2,when=None):
        return self.store.append_batch(run,'minecraft:crafting',when or self.when,total,offset,rows or [summary()])

    def test_batch_finalize_and_persistence_without_site_changes(self):
        original=(self.root/'pc/scripts/site-only.zs').read_bytes()
        initial=self.client.get('/api/server-recipes/status').json()
        self.assertEqual(initial['sources'],[])
        self.assertFalse(self.store.path.exists())
        row=summary(); second=summary('recipe-two',count=2,available=False)
        self.append(offset=1,rows=[second])
        self.assertEqual(self.client.get('/api/server-recipes').json()['total'],0)
        with self.assertRaises(SnapshotConflict): self.store.finalize('snapshot-one')
        first=self.append(rows=[row])
        self.assertEqual(first['received'],2)
        self.assertEqual(first['uninspectable'],1)
        self.assertEqual(self.append(rows=[row]),first)
        with self.assertRaises(SnapshotConflict): self.append(rows=[summary(count=5)])
        with self.assertRaises(SnapshotConflict): self.append(offset=1,rows=[row])
        self.assertEqual(self.store.append_details('snapshot-one',[detail(row,0)])['details_stored'],1)
        self.assertEqual(self.store.append_details('snapshot-one',[detail(row,0)])['details_stored'],1)
        with self.assertRaises(SnapshotConflict): self.store.append_details('snapshot-one',[{**detail(row,0),'width':2,'height':1,'ingredients':[None,None]}])
        self.assertTrue(self.store.finalize('snapshot-one')['current'])
        self.assertEqual(self.store.finalize('snapshot-one')['received'],2)
        reopened=ServerRecipeSnapshotStore(self.root/'pc')
        self.assertEqual(reopened.status('snapshot-one')['run']['details_stored'],1)
        items=self.client.get('/api/server-recipes').json()['items']
        self.assertEqual([x['site_output_match_count'] for x in items],[1,0])
        candidates=ServerRecipeCatalog(self.contexts['pc']).output_candidates('<minecraft:stone>')
        self.assertEqual(candidates['total'],2)
        self.assertEqual(ServerRecipeCatalog(self.contexts['pc']).output_candidates('<minecraft:stone> * 2')['total'],1)
        self.assertEqual(ServerRecipeCatalog(self.contexts['pc']).output_candidates('<minecraft:stone:1>')['total'],0)
        self.assertEqual(self.client.get('/api/server-recipes',params={'missing_site':'true'}).json()['total'],1)
        self.assertEqual(self.client.get('/api/server-recipes',params={'mod':'minecraft','q':'stone','source':'minecraft:crafting'}).json()['total'],2)
        named=self.client.get('/api/server-recipes',params={'q':'Камень'}).json()
        self.assertEqual(named['total'],2)
        self.assertEqual(named['items'][0]['display_ru'],'Камень')
        self.assertEqual(named['mods'],[{'id':'minecraft','count':2}])
        self.assertEqual(self.client.get('/api/server-recipes/detail',params={'run_id':'snapshot-one','id':row['id']}).json()['detail'],detail(row,0))
        self.assertIsNone(self.client.get('/api/server-recipes/detail',params={'run_id':'snapshot-one','id':second['id']}).json()['detail'])
        self.assertEqual(self.client.get('/api/server-recipes',headers={'X-Server-Id':'mobile'}).json()['total'],0)
        self.assertEqual((self.root/'pc/scripts/site-only.zs').read_bytes(),original)
        self.assertEqual(len(self.contexts['pc'].storage.list_recipes()),2)

    def test_stale_newer_run_and_append_only_history(self):
        row=summary()
        self.append(rows=[row],total=1)
        self.store.append_details('snapshot-one',[detail(row,0)])
        self.store.finalize('snapshot-one')
        self.append('older',rows=[row],total=1,when='2026-12-23T06:00:00Z')
        with self.assertRaises(SnapshotConflict): self.store.finalize('older')
        self.append('newer',rows=[row],total=1,when='2026-12-23T08:00:00Z')
        self.store.finalize('newer')
        self.assertEqual(self.store.status()['sources'][0]['run_id'],'newer')
        self.assertEqual(self.store.detail('snapshot-one',row['id'])['detail'],detail(row,0))
        self.assertIsNone(self.store.detail('newer',row['id'])['detail'])
        self.assertFalse(self.store.finalize('snapshot-one')['current'])

    def test_dynamic_zero_count_and_optional_summary_station(self):
        zero=summary('zero',count=0,available=False)
        row=summary(); row.pop('station')
        self.append(rows=[row,zero])
        inspected={**detail(row,0),'station':'minecraft:crafting_table'}
        self.store.append_details('snapshot-one',[inspected])
        self.store.finalize('snapshot-one')
        items=self.client.get('/api/server-recipes').json()['items']
        self.assertEqual(items[1]['site_output_match_status'],'unavailable')
        self.assertEqual(self.client.get('/api/server-recipes',params={'missing_site':'true'}).json()['total'],0)
        self.assertEqual(ServerRecipeCatalog(self.contexts['pc']).output_candidates('<minecraft:stone>')['total'],1)
        bad=summary('bad')
        bad['outputs'][0]['chance']=2
        with self.assertRaises(ValueError): self.append('invalid',rows=[bad],total=1)

    def test_invalid_source_bounds_and_atomic_detail_batch(self):
        first=summary()
        self.append(rows=[first,summary('other')])
        self.assertEqual(self.store.status('snapshot-one')['run']['received'],2)
        with self.assertRaises(ValueError): self.store.append_batch('bad','minecraft:hyper',self.when,1,0,[first])
        with self.assertRaises(ValueError): self.store.append_batch('bad','minecraft:crafting',self.when,1,1,[first])
        with self.assertRaises(SnapshotConflict):
            self.store.append_details('snapshot-one',[detail(first,0),detail(summary('other',count=2),1)])
        self.assertEqual(self.store.status('snapshot-one')['run']['details_stored'],0)
        self.assertEqual(self.client.get('/api/server-recipes',headers={'role':'none'}).status_code,401)
        self.assertEqual(self.client.get('/api/server-recipes',params={'limit':101}).status_code,422)

if __name__=='__main__': unittest.main()
