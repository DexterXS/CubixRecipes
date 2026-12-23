import unittest
from types import SimpleNamespace
from app.services.resource_research import ResearchIndex, validate_record, research_marker, research_index
from app.services.resource_semantics import apply_annotation
from app.services.resource_enrichment import field_coverage


def record(registry='Avaritia:Dire_Crafting',meta=0,variant_safe=False):
    return dict(registry=registry,meta=meta,variant_safe=variant_safe,purpose='Верстак с полем 9×9 для экстремальных рецептов.',tags=['role:crafting_machine','function:manual_crafting','form:workbench','color:blue','rarity:rare'],sources=['https://cleanroommc.com/groovy-script/mods/avaritia/extreme_crafting'],evidence='Документация интеграции подтверждает сетку 9×9.',scope='upstream_1.7.10')


def entry(registry='Avaritia:Dire_Crafting',meta=0,nbt=False):
    return SimpleNamespace(canonical_key=registry,meta=meta,has_nbt=nbt,nbt_raw='{}' if nbt else None)


BASE={'purpose':'Old guess','category':'machine','form':'block','material':None,'colors':[],'roles':['machine'],'tags':['form:block','role:machine'],'provenance':{}}


class ResearchTests(unittest.TestCase):
    def test_exact_fact_provenance_and_manual_priority(self):
        idx=ResearchIndex([record()]);value=idx.apply(BASE,entry())
        self.assertIn('9×9',value['purpose']);self.assertIn('function:manual_crafting',value['tags']);self.assertIn('form:workbench',value['tags']);self.assertNotIn('form:block',value['tags'])
        self.assertNotIn('color:blue',value['tags']);self.assertNotIn('rarity:rare',value['tags']);self.assertEqual(BASE['purpose'],'Old guess')
        self.assertEqual(value['provenance']['purpose'],'source-verified item documentation')
        self.assertEqual(field_coverage([value])['research'],1)
        annotated=apply_annotation(value,{'purpose':'Ручное описание','form':'custom','tags':[]})
        self.assertEqual(annotated['purpose'],'Ручное описание');self.assertEqual(annotated['research']['purpose'],value['purpose']);self.assertEqual(annotated['form'],'custom')
    def test_no_wrong_meta_or_nbt(self):
        idx=ResearchIndex([record()]);self.assertIsNone(idx.find(entry(meta=1)));self.assertIsNone(idx.find(entry(nbt=True)))
        self.assertIsNotNone(idx.find(entry('avaritia:dire_crafting')));self.assertIsNone(idx.find(entry('avaritia:dire_crafting'),False))
        shared=ResearchIndex([record(meta=None,variant_safe=True)]);self.assertIsNotNone(shared.find(entry(meta=3,nbt=True)))
    def test_unsafe_duplicate_and_scope(self):
        for change in ({'meta':None},{'sources':['javascript:alert(1)']},{'scope':'unknown'}):
            with self.assertRaises(ValueError):validate_record({**record(),**change})
        with self.assertRaises(ValueError):ResearchIndex([record(),record()])
        other=SimpleNamespace(server_id='mobile');self.assertIsNone(research_marker(other));self.assertIsNone(research_index(other,None).find(entry()))

    def test_published_hitech_dataset_contains_researched_workbench(self):
        ctx=SimpleNamespace(server_id='hitech');idx=research_index(ctx,research_marker(ctx))
        self.assertGreater(len(idx.exact),1000)
        fact=idx.find(entry())
        self.assertIsNotNone(fact);self.assertIn('9×9',fact['purpose']);self.assertIn('Ручной',fact['purpose'])
        self.assertTrue(fact['sources'])
