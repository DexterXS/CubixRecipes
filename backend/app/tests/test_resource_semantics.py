import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from app.items.item_catalog import ItemCatalogEntry,ItemCatalogService
from app.items.oredict_parser import OreDictVariantIndex,build_oredict_indexes
from app.services.resource_semantics import infer,apply_annotation,weight


def entry(registry,name='',meta=0,groups=None,nbt=None):
    raw=f'<{registry}:{meta}>' if meta else f'<{registry}>'
    if nbt: raw+=f'.withTag({nbt})'
    return ItemCatalogEntry(registry.lower(),registry,None,meta,bool(nbt),name,raw=raw,ore_groups=groups or [],nbt_raw=nbt)


class ResourceSemanticsTests(unittest.TestCase):
    def test_exact_oredict_legacy_lookup_and_cache_version(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); ore=root/'oredict.txt'
            ore.write_text(
                'Ore entries for <ore:ingotIron> :\n    <Mod:ingot:1>\n'
                'Ore entries for <ore:ingotCopper> :\n    <Mod:ingot:2>\n'
                'Ore entries for <ore:ingotGold> :\n    <Mod:ingot:2>.withTag({material:"Au B"})\n'
                'Ore entries for <ore:treeSapling> :\n    <minecraft:sapling:*>\n'
                'Ore entries for <ore:specific> :\n    <MOD:ingot:0>\n',encoding='utf-8')
            index=OreDictVariantIndex(ore)
            self.assertEqual(index.groups('Mod:ingot',1),['ingotIron'])
            self.assertEqual(index.groups('Mod:ingot',2),['ingotCopper'])
            self.assertEqual(index.groups('Mod:ingot',2,'{ material : "Au B" , }'),['ingotCopper','ingotGold'])
            self.assertEqual(index.groups('Mod:ingot',2,'{material:"AuB"}'),['ingotCopper'])
            self.assertEqual(index.groups('mod:ingot',1),[])  # real case collision
            self.assertEqual(index.groups('minecraft:sapling',3),['treeSapling'])
            # Legacy base-name lookup endpoints retain legacy public contract.
            _,legacy=build_oredict_indexes(ore)
            self.assertIn('ingotCopper',legacy['mod:ingot'])
            csv=root/'items.csv'
            csv.write_text('Item Name,Item ID,Item meta,Has NBT,Display Name\nMod:ingot,1,1,false,Iron Ingot\nMod:ingot,1,2,false,Copper Ingot\n',encoding='utf-8')
            service=ItemCatalogService(csv,root/'items.json',SimpleNamespace(entries_by_key={},resolve=lambda _:None,source_fingerprint=lambda:''),oredict_path=ore,cache_path=root/'cache.json')
            service.scan()
            self.assertEqual([x.ore_groups for x in service.entries],[['ingotIron'],['ingotCopper']])
            self.assertEqual(ItemCatalogService.CACHE_VERSION,4)

    def test_actual_oak_sapling_and_crypto_family(self):
        oak=infer(entry('minecraft:sapling','Саженец дуба',groups=['treeSapling']))
        self.assertEqual(oak['form'],'sapling')
        self.assertEqual(oak['category'],'plant')
        self.assertEqual(oak['material'],'plant')
        self.assertIn('species:oak',oak['tags'])
        self.assertEqual(oak['purpose'],'Саженец для выращивания дерева.')
        rig=infer(entry('cubix_crypto:mining_rig_4_core','Воздушный риг х4'))
        submerged=infer(entry('cubix_crypto:immersion_mining_rig_6_core','Погруженный риг x6'))
        oil=infer(entry('cubix_crypto:oil_rig_core','Нефтяная вышка'))
        asic=infer(entry('cubix_crypto:asic_1_core','Cbxminer C360'))
        self.assertEqual(rig['form'],'mining_rig')
        self.assertEqual(submerged['form'],'mining_rig')
        self.assertIn('role:crypto_mining',rig['tags'])
        self.assertIn('role:crypto_mining',asic['tags'])
        self.assertIn('role:oil_extraction',oil['tags'])
        self.assertNotIn('role:crypto_mining',oil['tags'])
        self.assertIsNone(rig['rarity'])

    def test_dark_oak_inflected_variant_is_not_regular_oak(self):
        for name in ('Саженец тёмного дуба','Саженец темного дуба','Тёмный дуб','Темный дуб','Dark Oak Sapling'):
            value=infer(entry('minecraft:sapling',name,meta=5,groups=['treeSapling']))
            self.assertIn('species:dark_oak',value['tags'],name)
            self.assertNotIn('species:oak',value['tags'],name)
        standard=infer(entry('minecraft:sapling','Саженец дуба',groups=['treeSapling']))
        self.assertIn('species:oak',standard['tags'])
        self.assertNotIn('species:dark_oak',standard['tags'])

    def test_machine_and_parts_context_no_fake_rarity(self):
        upgrade=infer(entry('energyadditions:eaexecutionmodule','Модуль улучшения энергетического силового меча'))
        self.assertIn('role:upgrade',upgrade['tags'])
        self.assertNotIn('role:weapon',upgrade['tags'])
        ae=infer(entry('appliedenergistics2:tile.BlockCellWorkbench','Верстак для ячеек'))
        self.assertEqual(ae['form'],'workbench')
        quarry=infer(entry('energyadditions:eamolecularquarry','Молекулярный Карьер'))
        self.assertEqual(quarry['form'],'quarry')
        self.assertIn('role:mining_machine',quarry['tags'])
        named=infer(entry('mod:unexplained','Limited Edition'))
        self.assertIsNone(named['rarity'])

    def test_manual_edit_overrides_labels_preserves_graph_facts(self):
        base=infer(entry('minecraft:sapling','Саженец дуба'))
        base['roles'].extend(['recipe_ingredient','recipe_output'])
        base['tags'].extend(['role:recipe_ingredient','role:recipe_output','display_color:green','silhouette:tall'])
        effective=apply_annotation(base,{'category':'Custom','material':'Manual metal','form':'Other Form',
            'rarity':'Custom Rare','color':'Blue','roles':['My Role'],'purpose':'Моё назначение','tags':['custom:test','material:plant']})
        self.assertEqual(effective['purpose'],'Моё назначение')
        self.assertEqual(effective['provenance']['rarity'],'manual annotation')
        for tag in ('category:custom','material:manual metal','form:other form','rarity:custom rare','color:blue','role:my role',
                    'role:recipe_ingredient','role:recipe_output','display_color:green','silhouette:tall','custom:test'):
            self.assertIn(tag,effective['tags'])
        self.assertNotIn('material:plant',effective['tags'])
        self.assertNotIn('role:plant_growth',effective['tags'])
        self.assertLess(weight('role:recipe_output'),weight('role:machine'))
        self.assertLess(weight('display_color:green'),weight('color:green'))
        self.assertEqual(weight('silhouette:tall'),0.25)
        self.assertEqual(weight('rarity:custom rare'),0.7)

if __name__=='__main__':unittest.main()
