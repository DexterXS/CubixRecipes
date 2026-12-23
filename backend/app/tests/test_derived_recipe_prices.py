from decimal import Decimal
from types import SimpleNamespace
import unittest
from app.services.derived_recipe_prices import DerivedRecipePrices, item_token
from app.parsers.recipe_parser import RecipeParser


def price(key, amount, meta=0, flags=['META']):
    return {'registryName':key,'meta':meta,'flags':flags,'price':amount,'nbt':None}

def recipe(out,inputs,count=1,kind='ct_shaped',id=None):
    if kind=='hypercube':
        matrix=[[None]*3 for _ in range(18)]
        for idx,r in enumerate(inputs):
            matrix[idx//3][idx%3]=r
    else:
        matrix=[inputs]
    p=RecipeParser()
    return p.build_recipe_from_matrix(kind,f'<{out}> * {count}',matrix,recipe_uid=id or out)

def estimate(recipes, prices, entries=()):
    rows=DerivedRecipePrices(recipes,entries,{'revision':1,'updated_at':None,'prices':prices}).calculate()['prices']
    return {r['raw']:r for r in rows}

class DerivedTests(unittest.TestCase):
    def test_multiple_recipes_per_unit_and_recursive(self):
        prices=[price('m:iron',4),price('m:gold',10),price('m:fixed',100)]
        recipes=[recipe('m:part',['<m:gold>'],id='costly'),recipe('m:part',['<m:iron>','<m:iron>'],count=4,id='cheap'),
                 recipe('m:machine',['<m:part>','<m:iron>']),
                 recipe('m:fixed',['<m:iron>']),recipe('m:uses_fixed',['<m:fixed>'])]
        values=estimate(recipes,prices)
        self.assertEqual(values['<m:part>']['price'],2)
        self.assertEqual(values['<m:part>']['recipe_id'],'cheap')
        self.assertEqual(values['<m:machine>']['price'],6)
        self.assertNotIn('<m:fixed>',values)
        self.assertEqual(values['<m:uses_fixed>']['price'],100)

    def test_partial_and_complete_preference(self):
        prices=[price('m:a',2),price('m:b',10)]
        recipes=[recipe('m:part',['<m:a>','<m:unpriced>'],count=2),
                 recipe('m:item',['<m:part>','<m:a>']),
                 recipe('m:other',['<m:unpriced>'],id='partial'),recipe('m:other',['<m:b>'],id='complete')]
        r=estimate(recipes,prices)
        self.assertEqual(r['<m:part>']['price'],1)
        self.assertTrue(r['<m:part>']['incomplete'])
        self.assertEqual(r['<m:item>']['price'],3)
        self.assertTrue(r['<m:item>']['incomplete'])
        self.assertEqual(r['<m:other>']['price'],10)
        self.assertFalse(r['<m:other>']['incomplete'])
        self.assertTrue(r['<m:other>']['unpriced_options'])

    def test_cycle_does_not_create_free_material(self):
        recipes=[recipe('m:a',['<m:b>'],2),recipe('m:b',['<m:a>'],2)]
        r=estimate(recipes,[])
        self.assertTrue(r['<m:a>']['incomplete'])
        self.assertTrue(r['<m:b>']['incomplete'])
        r=estimate(recipes+[recipe('m:a',['<m:anchor>'],id='legit')],[price('m:anchor',10)])
        self.assertEqual(r['<m:a>']['price'],10)
        self.assertEqual(r['<m:b>']['price'],5)
        self.assertFalse(r['<m:a>']['incomplete'])

    def test_cube_quantities_and_ore_alternatives_and_metadata(self):
        entries=[SimpleNamespace(canonical_key='m:iron',meta=0,raw='<m:iron>',ore_groups=['ingotIron']),
                 SimpleNamespace(canonical_key='m:steel',meta=0,raw='<m:steel>',ore_groups=['ingotIron']),
                 SimpleNamespace(canonical_key='m:variant',meta=1,raw='<m:variant:1>',ore_groups=[]),
                 SimpleNamespace(canonical_key='m:variant',meta=2,raw='<m:variant:2>',ore_groups=[])]
        recipes=[recipe('m:cube',['<ore:ingotIron> * 4 | <m:steel> * 2','<m:variant:*> * 2'],2,'hypercube')]
        r=estimate(recipes,[price('m:iron',1),price('m:steel',5),price('m:variant',3,1),price('m:variant',7,2)],entries)
        self.assertEqual(r['<m:cube>']['price'],5)
        self.assertFalse(r['<m:cube>']['incomplete'])
        self.assertEqual(item_token('<m:x:0>.withTag({ a: "x,}" , }) * 2'),'<m:x>.withTag({a:"x,}"})')

    def test_cache_invalidates_on_manual_revision_and_same_recipe_uid_edit(self):
        import tempfile
        from pathlib import Path
        from app.services.derived_price_cache import derived_prices_for_context
        from app.services.item_price_store import ItemPriceStore, validate_rows
        from app.services.manual_item_prices import ManualItemPriceStore
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            store=ItemPriceStore(directory)
            base=validate_rows([price('m:iron',4),price('m:gold',10)])
            installed=store.import_rows(base,'replace',0)
            rows=[recipe('m:part',['<m:iron>'],id='same-id')]
            ctx=SimpleNamespace(admin_data_dir=directory,server_id='pc',storage=SimpleNamespace(list_recipes=lambda:rows),
                item_catalog_service=SimpleNamespace(entries=[],last_cache_fingerprint='fixed'))
            first=derived_prices_for_context(ctx)
            self.assertEqual(first['prices'][0]['price'],4)
            self.assertIs(derived_prices_for_context(ctx),first)
            ManualItemPriceStore(directory).upsert(price('m:iron',6),0,installed)
            second=derived_prices_for_context(ctx)
            self.assertEqual(second['prices'][0]['price'],6)
            self.assertEqual(second['manual_revision'],1)
            rows[0]=recipe('m:part',['<m:gold>'],id='same-id')
            third=derived_prices_for_context(ctx)
            self.assertEqual(third['prices'][0]['price'],10)
            self.assertNotEqual(third['recipe_revision'],second['recipe_revision'])

if __name__=='__main__': unittest.main()
