import unittest
from app.services.resource_enrichment import icon_evidence, field_coverage, has_semantic_overlap, recipe_evidence

class EnrichmentTests(unittest.TestCase):
    def test_exact_sprite_observation_only(self):
        base={'tags':['domain:vanilla','form:sapling','color:red'],'colors':['red'],'roles':[],'provenance':{}}
        appearance={'palette':[{'color':'green','share':.80},{'color':'brown','share':.20}],'source':'nei_icon_exact'}
        observed=icon_evidence(base,appearance)
        self.assertEqual(observed['colors'],['green','brown'])
        self.assertIn('color:green',observed['tags'])
        self.assertNotIn('color:red',observed['tags'])
        fallback=icon_evidence(base,{**appearance,'source':'nei_icon_fallback'})
        self.assertEqual(fallback['colors'],['red'])
        self.assertEqual(field_coverage([fallback,observed])['appearance'],1)
        self.assertEqual(base['colors'],['red'])

    def test_recipe_roles_not_rarity(self):
        base={'tags':[],'roles':[],'rarity':None,'provenance':{}}
        value=recipe_evidence(base,produced=True,used=True)
        self.assertEqual(value['accessibility']['tier'],'craftable_and_ingredient')
        self.assertIsNone(value['rarity'])
        self.assertEqual(set(value['tags']),{'role:recipe_output','role:recipe_ingredient'})
        self.assertFalse(has_semantic_overlap(value['tags'],value['tags']))
        self.assertFalse(has_semantic_overlap(['domain:economy','mod_family:cubix','color:gray'],['domain:economy','mod_family:cubix','color:gray']))
        self.assertTrue(has_semantic_overlap(['role:crypto_mining','form:mining_rig'],['role:crypto_mining','form:asic']))
