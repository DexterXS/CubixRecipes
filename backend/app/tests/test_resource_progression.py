import json
import unittest

from app.services.resource_progression import estimate_stage, stages


def info(raw, domain=None, family=None):
    return {'raw': raw, 'mod_profile': {'domain': domain, 'family': family}}


def price(amount, status='installed'):
    return {'price': amount, 'status': status}


class TestProgression(unittest.TestCase):
    def test_labels_and_unknown(self):
        labels = stages()
        self.assertEqual([x['stage'] for x in labels], list(range(1, 8)))
        self.assertEqual([x['label_ru'] for x in labels],
                         ['Старт', 'Ранняя игра', 'Раннее развитие', 'Мидгейм',
                          'Позднее развитие', 'Эндгейм', 'Финальный этап'])
        result = estimate_stage({}, {}, {}, {})
        self.assertIsNone(result['stage'])
        self.assertEqual(result['confidence'], 'unknown')
        self.assertFalse(result['verified'])

    def test_price_never_alone_classifies(self):
        for amount in [.05, 2, 5000, 999999, 99999999999]:
            with self.subTest(amount=amount):
                r = estimate_stage({}, info('<opaque:item>'), price(amount), {})
                self.assertIsNone(r['stage'])
                self.assertEqual(r['confidence'], 'unknown')
                self.assertFalse(r['verified'])

    def test_curated_early_item_high_price_cannot_be_ultimate(self):
        r = estimate_stage({'form': 'ore'}, info('<minecraft:iron_ore>'), price(100000), {})
        self.assertEqual(r['stage'], 1)
        self.assertEqual(r['confidence'], 'high')

    def test_cheap_endgame_component_stays_endgame(self):
        r = estimate_stage({'form': 'crystal', 'roles': ['crafting_component']},
                           info('<DraconicEvolution:chaoticCore>'), price(.05), {})
        self.assertEqual(r['stage'], 7)
        self.assertFalse(r['verified'])
        self.assertEqual(r['evidence'][0]['source'], 'curated_tier_family')

    def test_exact_tier_nonmembers_are_not_inferred(self):
        for raw in ['<AdvancedSolarPanel:BlockAdvSolarPanel:4>', '<ThermalExpansion:Frame:4>',
                    '<ThermalExpansion:Frame:1>.withTag({custom:1})',
                    '<ThermalExpansion:Frame:*>', '<ThermalExpansion:Frame:32767>',
                    '<example:solarPanel:1>']:
            with self.subTest(raw=raw):
                r = estimate_stage({}, info(raw), price(1000), {})
                self.assertIsNone(r['stage'])
        self.assertEqual(estimate_stage({}, info('<ThermalExpansion:Frame:0>'), {}, {})['stage'], 2)

    def test_semantic_estimate_never_high_and_stack_quantity_no_stage_bump(self):
        base = {'form': 'generator', 'roles': ['power_generation']}
        a = estimate_stage(base, info('<example:generator>', 'technology'), price(2), {})
        b = estimate_stage(base, info('<example:generator>', 'technology'), price(2),
                           {'ingredient_quantity': 50000, 'breadth': 50})
        self.assertEqual(a['stage'], b['stage'])
        self.assertEqual(b['confidence'], 'low')

    def test_missing_and_partial_price_never_count_as_free(self):
        base = {'form': 'ore'}
        r = estimate_stage(base, info('<example:rareOre>'), price(.01, 'derived_partial'), {})
        self.assertIsNone(r['stage'])
        self.assertIn('unit_price_partial', [x['source'] for x in r['evidence']])

    def test_recipe_depth_lower_bound_and_cycle(self):
        sem = {'form': 'machine', 'roles': ['machine']}
        g = {'depth': 4, 'recipe_count': 3, 'unknown_inputs': 2, 'depth_is_lower_bound': True}
        result = estimate_stage(sem, info('<example:m>'), price(1), g)
        self.assertEqual(result['confidence'], 'low')
        dep = next(e for e in result['evidence'] if e['source'] == 'recipe_depth')
        self.assertTrue(dep['lower_bound'])
        cycle = estimate_stage({}, info('<example:m>'), price(1), {'depth': 7, 'cycle_detected': True})
        self.assertIsNone(cycle['stage'])

    def test_recipe_depth_and_function_can_corroborate(self):
        g = {'depth': 4, 'recipe_count': 2, 'unknown_inputs': 0, 'depth_is_lower_bound': False}
        r = estimate_stage({'form': 'energy_core', 'roles': ['equipment_upgrade']},
                           info('<example:core>'), price(.03), g)
        self.assertGreaterEqual(r['stage'], 4)
        self.assertEqual(r['confidence'], 'medium')

    def test_mod_landmark_interval_and_source(self):
        g = {'mod_landmark': {'stage_min': 5, 'stage_max': 6, 'confidence': 'high',
                              'reason': 'Known progression content', 'sources': ['https://example.test/guide']}}
        r = estimate_stage({'roles': ['crafting_component']}, info('<example:component>'), price(.05), g)
        self.assertIn(r['stage'], [5, 6])
        self.assertFalse(r['verified'])
        evidence = next(e for e in r['evidence'] if e['source'] == 'mod_landmark')
        self.assertEqual(evidence['sources'], ['https://example.test/guide'])

    def test_source_progression_tags_require_research_link(self):
        data = {'tags': ['progression:late_game']}
        self.assertIsNone(estimate_stage(data, info('<m:i>'), {}, {})['stage'])
        r = estimate_stage({'research': {'tags': ['progression:late_game'], 'sources': ['https://example.test/fact']}},
                           info('<m:i>'), {}, {})
        self.assertEqual(r['stage'], 6)
        self.assertFalse(r['verified'])

    def test_common_material_forms_only_low_confidence(self):
        for semantic, expected in [
            ({'material': 'copper', 'form': 'ingot', 'category': 'material'}, 2),
            ({'material': 'tin', 'form': 'ore', 'category': 'material'}, 2),
            ({'material': 'wood', 'form': 'stairs', 'category': 'building'}, 2),
            ({'material': 'glass', 'form': 'pane', 'category': 'decoration'}, 2),
            ({'material': 'steel', 'form': 'gear', 'category': 'component'}, 3),
            ({'material': 'stone', 'form': 'axe', 'category': 'tool', 'roles': ['tool']}, 1),
        ]:
            with self.subTest(semantic=semantic):
                r = estimate_stage(semantic, info('<other:thing>'), price(50000), {})
                self.assertEqual(r['stage'], expected)
                self.assertEqual(r['confidence'], 'low')

    def test_mundane_food_and_crops_require_context(self):
        plant = {'form': 'sapling', 'roles': ['plant_growth'], 'material': 'plant', 'category': 'plant'}
        food = {'form': 'food', 'category': 'food', 'roles': ['food']}
        self.assertEqual(estimate_stage(plant, info('<other:plant>', 'agriculture'), {}, {})['stage'], 1)
        self.assertEqual(estimate_stage(food, info('<other:food>', 'agriculture'), {}, {})['stage'], 2)
        self.assertIsNone(estimate_stage(food, info('<unknown:food>'), {}, {})['stage'])
        self.assertIsNone(estimate_stage({'form': 'decorative_block', 'category': 'decoration'},
                                         info('<unknown:ornament>'), price(.2), {})['stage'])

    def test_specialized_material_requires_checked_material_and_role(self):
        sem = {'material': 'iridium', 'form': 'ingot', 'roles': ['crafting_component']}
        self.assertIsNone(estimate_stage(sem, info('<other:opaque>'), {}, {})['stage'])
        sem['research'] = {'tags': ['material:iridium','role:crafting_component'],
                           'sources': ['https://example.test/guide']}
        result = estimate_stage(sem, info('<other:opaque>'), price(.05), {})
        self.assertEqual(result['stage'], 4)
        self.assertEqual(result['confidence'], 'low')

    def test_observed_recipe_and_price_can_give_low_estimate(self):
        sem={'category':'component','roles':['crafting_component']}
        r=estimate_stage(sem,info('<mod:part>'),price(100),{'recipe_count':1,'depth':None})
        self.assertEqual(r['stage'],5)
        self.assertEqual(r['confidence'],'low')
        self.assertIsNone(estimate_stage(sem,info('<mod:part>'),price(100),{})['stage'])
        self.assertIsNone(estimate_stage(sem,info('<mod:part>'),price(999999),{'recipe_count':1})['stage'])

    def test_fresh_results_and_serializable(self):
        x = estimate_stage({}, info('<IC2:blockElectric:7>'), price(1.75), {})
        y = estimate_stage({}, info('<IC2:blockElectric:7>'), price(1.75), {})
        self.assertEqual(x, y)
        self.assertEqual(x['stage'], 3)
        json.dumps(x)
        x['evidence'][0]['reason'] = 'edited'
        self.assertNotEqual(x, y)


if __name__ == '__main__':
    unittest.main()
