import unittest
from app.services.progression_variants_custom import custom_progression_evidence as evidence

class CustomProgressionTests(unittest.TestCase):
    def get(self, registry, meta=0, **info):
        return evidence({"registry": registry, "meta": meta, **info}, {})

    def test_exact_draconic_tiers(self):
        for i, tier in enumerate(("orichalcum", "chaotic", "demonic")):
            item = self.get("draconicrevolt:der_awakened"+tier+"block")
            self.assertEqual(item["stage_min"], 5+i)
            self.assertEqual(item["scope"], "cubix")
        self.assertLess(self.get("draconicrevolt:der_demonicore")["stage_min"], 7)
        self.assertIsNone(self.get("draconicrevolt:der_orichalcumblock", 3))

    def test_machine_and_tier_safety(self):
        self.assertLess(self.get("energyadditions:eaadvfurnace")["stage_min"], self.get("energyadditions:eaadvfurnaceultra")["stage_min"])
        self.assertLess(self.get("energyadditions:eareplicator")["stage_min"], self.get("energyadditions:eareplicatorultra")["stage_min"])
        self.assertIsNone(self.get("energyadditions:eaadvfurnace", 8))
        self.assertIsNone(self.get("energyadditions:eareplicator", name="Creative test item"))

    def test_exact_collector_metas(self):
        self.assertIsNone(self.get("cubixcollectors:neutorniumCollectorX1", 0))
        self.assertLess(self.get("cubixcollectors:neutorniumCollectorX1", 3)["stage_min"], self.get("cubixcollectors:neutorniumCollectorX11", 3)["stage_min"])
        self.assertIsNone(self.get("cubixcollectors:neutorniumCollectorX12", 3))

    def test_jobs_not_universal_tiers(self):
        self.assertEqual(self.get("cubix_jobs:ore_coal")["confidence"], "low")
        self.assertIsNone(self.get("cubix_jobs:global_job_booster_potion", 40))
        self.assertIsNone(self.get("cubix_jobs:configuration_wand"))

    def test_cross_version_access_uncertainty(self):
        rule = self.get("betterend:amber_ore")
        self.assertEqual(rule["scope"], "upstream_reference")
        self.assertEqual(rule["confidence"], "low")
        self.assertIn("не проверены", rule["reason"])
        self.assertIsNone(self.get("betterend:andesite_pedestal"))
        self.assertIsNone(self.get("betternether:unknown"))

    def test_no_mod_or_name_guesses(self):
        self.assertIsNone(self.get("contenttweaker:some", name="Демоническая руда"))
        self.assertIsNone(self.get("draconicrevolt:der_demonicore", True))
        self.assertIsNone(self.get("energyadditions:eaadminm"))
        self.assertIsNone(self.get("betterend:amber_ore", 1))
