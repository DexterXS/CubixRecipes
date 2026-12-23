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

    def test_pixel_share_vector_and_shade_aware_similarity(self):
        from app.services.resource_visual_similarity import visual_features,visual_similarity,semantic_coordinates
        from app.services.resource_semantics import weight
        a={'source':'nei_icon_fallback','palette':[{'color':'cyan','shade':'light_cyan','share':.7},{'color':'blue','shade':'dark_blue','share':.3}]}
        b={'source':'nei_icon_fallback','palette':[{'color':'cyan','shade':'light_cyan','share':.7},{'color':'blue','shade':'dark_blue','share':.3}]}
        c={'source':'nei_icon_exact','palette':[{'color':'cyan','shade':'dark_cyan','share':.7},{'color':'blue','shade':'light_blue','share':.3}]}
        self.assertAlmostEqual(visual_similarity(a,b)[0],1)
        self.assertAlmostEqual(visual_similarity(a,c)[0],.65)
        features=visual_features(a)
        self.assertEqual(features['display_color:cyan'],.7)
        self.assertEqual(features['display_shade:dark_blue'],.3)
        vector=semantic_coordinates(features.keys(),weight,a)
        self.assertGreater(vector['display_color:cyan'],vector['display_color:blue'])
        self.assertAlmostEqual(vector['display_shade:dark_blue']**2,weight('display_shade:dark_blue')*.3,places=5)
        self.assertEqual(visual_similarity(a,None)[0],0)
        merged=icon_evidence({'tags':[],'colors':[],'provenance':{}},a)
        self.assertEqual(merged['colors'],[])
        self.assertIn('display_color:cyan',merged['tags'])
        self.assertIn('display_shade:dark_blue',merged['tags'])
        self.assertEqual(field_coverage([merged])['display_palette'],1)

    def test_recipe_purpose_only_with_positive_evidence(self):
        from app.services.resource_enrichment import recipe_purpose_evidence
        base={'tags':[],'roles':[],'purpose':None,'provenance':{}}
        self.assertIs(recipe_purpose_evidence(base,output_names=[],produced=False),base)
        value=recipe_purpose_evidence(base,output_names=['Интерфейс','Интерфейс','Панель'],produced=False)
        self.assertEqual(value['purpose'],'Подходит для изготовления «Интерфейс» и «Панель» по рецептам сайта.')
        self.assertEqual(field_coverage([value])['recipe_description'],1)
        self.assertEqual(field_coverage([value])['research'],0)
        precise={**base,'purpose':'Описание из документации','research':{'scope':'cubix'}}
        self.assertIs(recipe_purpose_evidence(precise,output_names=['Интерфейс'],produced=True),precise)
        self.assertIsNone(base['purpose'])
