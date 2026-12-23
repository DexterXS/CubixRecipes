import json
import unittest

from app.mcp.costs import PriceLookup
from app.services.recipe_design_economy import economy_rules, review_economy


def lookup(*rows):
    return PriceLookup({'revision': 1, 'updated_at': None,
                        'prices': [{'registryName': k, 'meta': m, 'price': p, 'flags': ['META']}
                                   for k, m, p in rows]})


def complete(value, high=None):
    return {'complete': True, 'input_min': value, 'input_max': value if high is None else high,
            'known_cells_subtotal_min': value}


def partial(value):
    return {'complete': False, 'input_min': None, 'input_max': None,
            'known_cells_subtotal_min': value}


def codes(result):
    return {w['code']: w['severity'] for w in result['warnings']}


SOL = 'AdvancedSolarPanel:BlockAdvSolarPanel'
HYBRID = '<' + SOL + ':1>'
TE = 'ThermalExpansion:Frame'


class TestRecipeDesignEconomy(unittest.TestCase):
    def test_quantity_and_peer_bounds(self):
        prices = lookup((SOL, 0, 9), (SOL, 1, 12.5), (SOL, 2, 50))
        r = review_economy(HYBRID, 4, complete(32), prices)
        assert r['family'] == 'solar_panel'
        assert r['rank'] == 3
        assert r['output_floor']['price'] == 12.5
        assert r['previous_peer']['price'] == 9
        assert r['next_peer']['price'] == 50
        assert r['unit_cost'] == 8
        assert r['display'] == '8'
        assert codes(r)['below_output_floor'] == 'warning'
        assert codes(r)['below_lower_tier_floor'] == 'warning'


    def test_balanced_recipe_and_expensive_advisory(self):
        prices = lookup((SOL, 0, 9), (SOL, 1, 12.5), (SOL, 2, 50))
        r = review_economy(HYBRID, 2, complete(30), prices)
        assert r['warnings'] == []
        r = review_economy(HYBRID, 2, complete(30, 120), prices)
        assert r['unit_cost'] == 15
        assert r['unit_cost_max'] == 60
        assert codes(r) == {'above_next_tier_floor': 'advisory'}


    def test_incomplete_cost_is_not_zero_or_definite_failure(self):
        prices = lookup((SOL, 0, 9), (SOL, 1, 12.5), (SOL, 2, 50))
        r = review_economy(HYBRID, 2, partial(12), prices)
        assert not r['complete']
        assert r['unit_cost'] is None
        assert r['known_unit_cost'] == 6
        assert r['display'] == '6 + X'
        assert 'below_output_floor' not in codes(r)
        assert 'below_lower_tier_floor' not in codes(r)
        assert codes(r)['output_floor_unverified'] == 'advisory'
        assert codes(r)['lower_tier_comparison_unverified'] == 'advisory'


    def test_incomplete_known_portion_already_above_next_tier(self):
        r = review_economy(HYBRID, 2, partial(102),
                           lookup((SOL, 1, 12.5), (SOL, 2, 50)))
        assert r['display'] == '51 + X'
        assert codes(r)['above_next_tier_floor'] == 'advisory'


    def test_unknown_missing_peer_and_inverted_configured_floors(self):
        prices = lookup((TE, 0, 5), (TE, 2, 2), (TE, 3, 10))
        r = review_economy('<ThermalExpansion:Frame:2>', 1, complete(3), prices)
        assert r['previous_peer']['raw'] == '<ThermalExpansion:Frame>'
        assert r['peer_floors'][1]['price'] is None
        assert codes(r)['configured_tier_inversion'] == 'warning'
        assert codes(r)['below_lower_tier_floor'] == 'warning'
        assert 'below_output_floor' not in codes(r)


    def test_nonmember_is_not_inferred(self):
        for raw in ['<ThermalExpansion:Frame:4>', '<ThermalExpansion:Frame:*>',
                    '<ThermalExpansion:Frame:32767>', '<ThermalExpansion:Frame:1>.withTag({foo:1})',
                    '<ThermalExpansion:Frame:1*>', '<ore:ingotIron>',
                    '<AdvancedSolarPanel:BlockAdvSolarPanel:4>', '<example:solarPanel:1>']:
            with self.subTest(raw=raw):
                r = review_economy(raw, 1, complete(20),
                                   lookup((TE, 1, 2), (SOL, 4, 999999)))
                assert r['family'] is None
                assert r['peer_floors'] == []


    def test_exact_zero_meta_normalization_and_nonconsecutive_ic2_tier_ids(self):
        r = review_economy('<IC2:blockElectric:0>', 1, complete(2),
                           lookup(('IC2:blockElectric', 0, .6), ('IC2:blockElectric', 7, 1.75)))
        assert r['family'] == 'ic2_energy_storage'
        assert r['rank'] == 1
        assert r['next_peer']['raw'] == '<IC2:blockElectric:7>'


    def test_conflicting_output_price_remains_unknown(self):
        r = review_economy(HYBRID, 1, complete(5),
                           lookup((SOL, 1, 12.5), (SOL, 1, 20)))
        assert r['output_floor']['status'] == 'ambiguous'
        assert r['output_floor']['price'] is None
        assert 'unknown_output_floor' in codes(r)
        assert 'below_output_floor' not in codes(r)


    def test_rules_have_unique_exact_members_and_fresh_json(self):
        data = economy_rules()
        members = [r['raw'] for family in data['families'] for r in family['members']]
        assert len(set(members)) == len(members)
        assert len(data['families']) >= 10
        json.dumps(data, ensure_ascii=False)
        data['families'][0]['members'].clear()
        assert economy_rules()['families'][0]['members']


    def test_bad_quantity_rejected(self):
        for amount in [0, -1, True, 1.5]:
            with self.subTest(amount=amount), self.assertRaises(ValueError):
                review_economy(HYBRID, amount, complete(10), lookup())


if __name__ == "__main__":
    unittest.main()
