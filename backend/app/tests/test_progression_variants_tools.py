import unittest
from app.services.progression_variants_tools import tools_progression_evidence


def hint(raw, name=''):
    return tools_progression_evidence({'raw':raw,'name':name}, {})


class TestVariants(unittest.TestCase):
    def test_exact_material_parts(self):
        wood = hint('<TConstruct:pickaxeHead>')
        cobalt = hint('<TConstruct:pickaxeHead:10>')
        manyullyn = hint('<TConstruct:toolRod:12>')
        infinity = hint('<TConstruct:pickaxeHead:501>')
        self.assertEqual((wood['stage_min'],wood['stage_max']),(1,2))
        self.assertEqual((cobalt['stage_min'],cobalt['stage_max']),(3,4))
        self.assertEqual((manyullyn['stage_min'],manyullyn['stage_max']),(4,5))
        self.assertEqual((infinity['stage_min'],infinity['stage_max']),(7,7))
        self.assertTrue(cobalt['sources'])

    def test_extra_material_exact_no_unknown_fallback(self):
        self.assertEqual(hint('<ExtraTiC:pickaxeHead:179>')['stage_min'],5)
        self.assertEqual(hint('<ExtraTiC:toolrod:2000>')['stage_min'],2)
        self.assertIsNone(hint('<ExtraTiC:pickaxeHead:0>','Wood'))
        self.assertIsNone(hint('<ExtraTiC:pickaxeHead:141>'))
        self.assertIsNone(hint('<ExtraTiC:opaque:179>'))

    def test_nbt_exact_composition_strongest_component(self):
        result=hint('<TConstruct:pickaxe>.withTag({InfiTool:{Built:1b,Head:0,Handle:12,Accessory:0},display:{Name:"wood"}})')
        self.assertEqual(result['stage_min'],4)
        self.assertEqual(result['material_ids'],[0,12,0])
        self.assertEqual(result['confidence'],'medium')

    def test_unknown_nbt_never_infer_by_name_or_renderer(self):
        for raw in [
            '<TConstruct:pickaxe>',
            '<TConstruct:pickaxe>.withTag({InfiTool:{Built:1b,Head:0,Handle:0}})',
            '<TConstruct:pickaxe>.withTag({InfiTool:{Built:1b,Head:0,Handle:999,Accessory:0}})',
            '<TConstruct:pickaxe>.withTag({InfiTool:{Built:1b,RenderHead:0,Handle:0,Accessory:0}})',
            '<TConstruct:pickaxe>.withTag({InfiTool:{Built:0b,Head:0,Handle:0,Accessory:0}})',
            '<TConstruct:pickaxe>.withTag({display:{InfiTool:{Built:1b,Head:0,Handle:0,Accessory:0}}})',
            '<TConstruct:pickaxe>.withTag({InfiTool:{Built:1b,Head:10,Head:0,Handle:0,Accessory:0}})',
        ]:
            with self.subTest(raw=raw):
                self.assertIsNone(hint(raw,'Wooden pickaxe'))

    def test_bowstring_nonzero_unknown_and_bolt_dual_material(self):
        self.assertIsNone(hint('<TConstruct:ShortBow>.withTag({InfiTool:{Built:1b,Head:0,Handle:10,Accessory:0}})'))
        result=hint('<TConstruct:BoltPart:10>.withTag({DualMat:{Material2:2}})')
        self.assertEqual(result['stage_min'],3)
        self.assertIsNone(hint('<TConstruct:BoltPart:10>'))

    def test_heavy_tool_needs_forge_regardless_of_wood(self):
        result=hint('<TConstruct:hammer>.withTag({InfiTool:{Built:1b,Head:0,Handle:0,Accessory:0,Extra:0}})')
        self.assertEqual(result['stage_min'],3)

    def test_misc_material_and_station_exact_metadata(self):
        self.assertEqual(hint('<TConstruct:ToolStationBlock:1>')['stage_min'],1)
        self.assertEqual(hint('<TConstruct:ToolForgeBlock:11>')['stage_min'],3)
        self.assertEqual(hint('<TConstruct:materials:30>')['stage_min'],4)
        self.assertIsNone(hint('<TConstruct:creativeModifier>'))
        self.assertIsNone(hint('<TConstruct:ToolStationBlock:99>'))
        self.assertIsNone(hint('<TConstruct:pickaxeHead:*>'))

    def test_raw_info_mismatch_no_hint(self):
        self.assertIsNone(tools_progression_evidence({'raw':'<TConstruct:pickaxeHead:10>',
                                                      'registry':'TConstruct:pickaxeHead','meta':1}, {}))


if __name__ == '__main__':
    unittest.main()
