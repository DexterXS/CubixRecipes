import unittest
from app.services.progression_mod_evidence import mod_progression_evidence

class ModProgressionEvidenceTests(unittest.TestCase):
    def evidence(self,registry,meta=0,**info):
        return mod_progression_evidence({"registry":registry,"meta":meta,**info},{})
    def test_ic2_exact_meta_and_order(self):
        names=[(0,2),(7,3),(1,4),(2,5)]
        for meta,stage in names:
            self.assertEqual(self.evidence("IC2:blockElectric",meta)["stage_min"],stage)
        self.assertIsNone(self.evidence("IC2:blockElectric",99))
    def test_material_in_late_mod_not_ultimate(self):
        self.assertLess(self.evidence("DraconicEvolution:draconiumOre")["stage_max"],6)
        self.assertEqual(self.evidence("Avaritia:Resource",6)["stage_min"],7)
        self.assertLess(self.evidence("Avaritia:Double_Craft")["stage_max"],7)
    def test_variant_and_debug_safety(self):
        self.assertIsNone(self.evidence("ThermalExpansion:Machine",0,name="Резонирующая красная печь"))
        self.assertIsNone(self.evidence("ThermalExpansion:Cell",0,name="Creative Energy Cell"))
        self.assertIsNone(self.evidence("appliedenergistics2:item.ItemAdvancedStorageCell.256k"))
        self.assertEqual(self.evidence("thermalexpansion:Frame",3)["stage_min"],5)
    def test_unknown_mod_or_nbt_species_no_guess(self):
        self.assertIsNone(self.evidence("gendustry:HoneyComb",518))
        self.assertIsNone(self.evidence("DraconicEvolution:fakeNewItem"))
    def test_cubix_source_distinguished(self):
        ev=self.evidence("cubixforestryadditions:tile.multi_apiary_middle")
        self.assertEqual(ev["scope"],"cubix")
        self.assertTrue(ev["sources"][0].startswith("https://cubixworld.net/"))
        self.assertLessEqual(ev["stage_min"],ev["stage_max"])
