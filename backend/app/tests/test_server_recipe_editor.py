import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.server_recipes import router
from app.services.recipe_service import RecipeService
from app.parsers.recipe_parser import RecipeParser
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore


def stack(registry, damage=0, count=1):
    return {'delegate':registry, 'damage':damage,'count':count}


def ingredient(registry, damage=0):
    return {'alternatives':[stack(registry,damage)], 'fluidAlternatives':[], 'consumed':True}


def shaped(id='ender-chest'):
    result=stack('minecraft:ender_chest',count=2)
    cells=[ingredient('minecraft:obsidian',32767) for _ in range(9)]
    cells[4]=ingredient('minecraft:ender_eye')
    return {'id':id,'source':'minecraft:crafting','type':'crafting','sourceIndex':0,
            'layout':'shaped','handlerClass':'net.minecraft.item.crafting.ShapedRecipes',
            'detailsAvailable':True,'station':'minecraft:crafting_table','mirrored':True,
            'width':3,'height':3,'ingredients':cells,'conditions':{},
            'outputs':[{'stack':result,'chance':1.0}],'result':result}


def summary(detail):
    return {key:value for key,value in detail.items()
            if key not in {'width','height','ingredients','conditions','mirrored','sourceIndex'}}


class ServerRecipeEditorTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=Path(self.temp.name)
        self.store=ServerRecipeSnapshotStore(self.path/'pc')
        app=FastAPI()
        @app.middleware('http')
        async def auth(request:Request,call_next):
            if request.headers.get('role')!='none':
                request.state.auth_user={'role':'member'}
            server=request.headers.get('X-Server-Id','pc')
            request.state.server_context=SimpleNamespace(server_id=server,admin_data_dir=self.path/server)
            return await call_next(request)
        app.include_router(router)
        self.client=TestClient(app)

    def tearDown(self):
        self.client.close()
        self.temp.cleanup()

    def add(self, rows, skip_details=False):
        for index,row in enumerate(rows):
            row['sourceIndex']=index
        self.store.append_batch('run','minecraft:crafting','2026-12-23T07:00:00Z',len(rows),0,[summary(row) for row in rows])
        if not skip_details:
            self.store.append_details('run',rows)
        self.store.finalize('run')

    def request(self,id,**kwargs):
        return self.client.get('/api/server-recipes/editor-preview',params={'run_id':'run','id':id},**kwargs)

    def test_exact_ender_chest_preview_no_write_and_server_scope(self):
        row=shaped()
        self.add([row])
        response=self.request(row['id'])
        self.assertEqual(response.status_code,200)
        result=response.json()
        self.assertTrue(result['supported'])
        self.assertEqual(result['server_id'],'pc')
        recipe=result['recipe']
        self.assertEqual(recipe['recipe_uid'],'new-recipe')
        self.assertEqual(recipe['source']['kind'],'server_snapshot')
        self.assertIsNone(recipe['source']['path'])
        self.assertEqual(recipe['output_amount'],2)
        self.assertEqual(recipe['output']['raw'],'<minecraft:ender_chest>')
        self.assertEqual(recipe['matrix'][1][1]['raw'],'<minecraft:ender_eye>')
        self.assertEqual(recipe['matrix'][0][0]['raw'],'<minecraft:obsidian:*>')
        self.assertEqual(recipe['matrix'][0][0]['parsed']['metaKind'],'wildcard')
        self.assertIsNone(recipe['remove_template'])
        parsed=RecipeParser().build_recipe_from_matrix(
            recipe_type=recipe['recipe_type'],output_raw=recipe['output']['raw']+' * 2',
            matrix=[[c['raw'] for c in r] for r in recipe['matrix']],binding_mode=recipe['binding_mode'])
        script=RecipeService(None,RecipeParser()).render_recipe(parsed)
        self.assertEqual(script.count('<minecraft:obsidian:*>'),8)
        self.assertIn('<minecraft:ender_chest> * 2',script)
        self.assertNotIn('recipes.remove',script)
        self.assertEqual(self.store.detail('run',row['id'])['detail'],row)
        self.assertEqual(self.request(row['id'],headers={'X-Server-Id':'mobile'}).status_code,404)
        self.assertEqual(self.request(row['id'],headers={'role':'none'}).status_code,401)

    def test_shaped_empty_center_and_shapeless(self):
        rectangle=shaped('rectangle')
        rectangle.update(width=3,height=2,ingredients=[ingredient('minecraft:stone',2),None,ingredient('minecraft:stone'),None,ingredient('minecraft:iron_ingot'),None])
        loose=shaped('loose')
        for key in ('width','height','mirrored'): loose.pop(key)
        loose.update(layout='shapeless',handlerClass='net.minecraftforge.oredict.ShapelessOreRecipe',ingredients=[ingredient('minecraft:stone'),ingredient('minecraft:coal',1)])
        self.add([rectangle,loose])
        r=self.request('rectangle').json()['recipe']
        self.assertEqual((r['grid_w'],r['grid_h']),(3,2))
        self.assertIsNone(r['matrix'][0][1]['raw'])
        self.assertEqual(r['matrix'][0][0]['raw'],'<minecraft:stone:2>')
        s=self.request('loose').json()['recipe']
        self.assertEqual(s['recipe_type'],'ct_shapeless')
        self.assertEqual([c['raw'] for row in s['matrix'] for c in row if c['raw']],['<minecraft:stone>','<minecraft:coal:1>'])

    def test_unsupported_semantics_are_never_silently_discarded(self):
        rows=[]
        def case(code,change):
            r=shaped(code);change(r);rows.append(r)
        case('unsupported_nbt',lambda r:r['ingredients'][0]['alternatives'][0].update(tag={'compressedNbt':'opaque'}))
        case('ingredient_alternatives',lambda r:r['ingredients'][0]['alternatives'].append(stack('minecraft:dirt')))
        case('nonconsumed_ingredient',lambda r:r['ingredients'][0].update(consumed=False))
        case('fluid_ingredient',lambda r:r['ingredients'][0].update(fluidAlternatives=[{'fluid':'water','amount':1000}]))
        case('ingredient_quantity',lambda r:r['ingredients'][0]['alternatives'][0].update(count=2))
        case('unsupported_mirror',lambda r:r.update(mirrored=False))
        case('custom_conditions',lambda r:r.update(conditions={'energy':5}))
        case('unsupported_handler',lambda r:r.update(handlerClass='mod.custom.Recipe'))
        case('multiple_or_dynamic_outputs',lambda r:r['outputs'].append({'stack':stack('minecraft:stone'),'chance':1.0}))
        self.add(rows)
        for row in rows:
            with self.subTest(id=row['id']):
                got=self.request(row['id']).json()
                self.assertFalse(got['supported'])
                self.assertEqual(got['reason_code'],row['id'])
                self.assertTrue(got['reason_en'])
                self.assertIsNone(got['recipe'])

    def test_missing_details_no_preview(self):
        self.add([shaped()],skip_details=True)
        got=self.request('ender-chest').json()
        self.assertFalse(got['supported'])
        self.assertEqual(got['reason_code'],'details_unavailable')
        self.assertIsNone(got['recipe'])
