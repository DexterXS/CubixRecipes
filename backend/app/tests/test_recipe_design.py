from types import SimpleNamespace
import unittest

from app.services.recipe_design import output_kind, roles_for_matrix, review_indexed_peer_costs


class RecipeDesignTests(unittest.TestCase):
    def test_exact_semantics_and_alternatives(self):
        class Catalogue:
            def _find(self, token):
                if token == '<mod:missing>':
                    raise KeyError(token)
                return token, {}
            def _effective(self, token, data):
                return ({'roles': ['machine_component', 'power_transfer'] if token == '<mod:wire>' else ['machine_component'],
                         'form':'wire' if token == '<mod:wire>' else 'plate', 'category':'component'},None)
        roles, unknown = roles_for_matrix(Catalogue(),[
            ['<mod:wire> * 2 | <mod:plate>', '<mod:missing> | <mod:wire>']
        ])
        self.assertEqual(roles['<mod:wire> * 2 | <mod:plate>'], ['category:component','machine_component'])
        self.assertEqual(roles['<mod:missing> | <mod:wire>'], [])
        self.assertEqual(unknown, ['<mod:missing>'])
        self.assertEqual(output_kind({'form':'solar_panel','roles':['power_generation']}),'solar')
        self.assertIsNone(output_kind(None))

    def test_peer_cost_exact_and_complete(self):
        a=SimpleNamespace(output=SimpleNamespace(raw='<mod:frame:1>',quantity=2),recipe_uid='known')
        b=SimpleNamespace(output=SimpleNamespace(raw='<mod:frame:2>',quantity=1),recipe_uid='other')
        c=SimpleNamespace(output=SimpleNamespace(raw='<mod:frame:1>',quantity=1),recipe_uid='incomplete')
        storage=SimpleNamespace(search_by_output=lambda raw:[a,b,c])
        price=SimpleNamespace(recipe_cost=lambda recipe, derived: {'complete':recipe.recipe_uid!='incomplete','input_min':20})
        economy={'previous_peer':{'raw':'<mod:frame:1>'},'next_peer':None,'unit_cost':8,'warnings':[]}
        review_indexed_peer_costs(storage,price,{},economy)
        self.assertEqual(economy['indexed_peer_costs'][0]['known_min_unit_cost'],10)
        self.assertEqual(economy['indexed_peer_costs'][0]['indexed_count'],2)
        self.assertEqual(economy['warnings'][0]['code'],'indexed_recipe_tier_inversion')
