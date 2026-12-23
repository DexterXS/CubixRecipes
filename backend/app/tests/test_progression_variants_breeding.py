import unittest
from app.services.progression_variants_breeding import breeding_progression_evidence

class BreedingEvidenceTest(unittest.TestCase):
    def ev(self,registry,raw="",meta=0,**info):
        return breeding_progression_evidence(dict(registry=registry,raw=raw,meta=meta,**info),{})
    def test_exact_forest_species_have_different_depth(self):
        def sample(uid):
            return self.ev("Forestry:beeDroneGE",'<Forestry:beeDroneGE>.withTag({Genome:{Chromosomes:[{UID0:"forestry.species'+uid+'",UID1:"forestry.species'+uid+'"}]}})')
        root,late=sample("Forest"),sample("Phantasmal")
        self.assertEqual(root["stage_min"],2)
        self.assertEqual(late["stage_min"],5)
        self.assertGreater(late["stage_min"],root["stage_max"])
    def test_custom_allele_is_uncertain(self):
        e=self.ev("Forestry:beePrincessGE",'<Forestry:beePrincessGE>.withTag({UID0:"gendustry.bee.Neutronium",UID1:"forestry.speciesForest"})')
        # Unknown genome cannot be inferred merely from display name.
        self.assertEqual(e["confidence"],"low")
        full=self.ev("Genetics:serumArray",'<Genetics:serumArray>.withTag({genes:[{allele:"gendustry.bee.Neutronium"}]})')
        self.assertEqual(full["confidence"],"low")
        self.assertGreaterEqual(full["stage_max"],6)
    def test_genetic_container_not_starter(self):
        e=self.ev("gendustry:GeneSample",'<gendustry:GeneSample>.withTag({allele:"forestry.speciesForest"})')
        self.assertGreaterEqual(e["stage_min"],4)
    def test_tree_separate_from_bee(self):
        root=self.ev("Forestry:sapling",'<Forestry:sapling>.withTag({UID0:"forestry.treeOak"})')
        end=self.ev("Forestry:sapling",'<Forestry:sapling>.withTag({UID0:"forestry.treeBaobab"})')
        self.assertLess(root["stage_min"],end["stage_min"])
    def test_not_modwide(self):
        self.assertIsNone(self.ev("Forestry:unknownRareItem"))
        self.assertIsNone(self.ev("Botany:ceramic",name="Creative"))
        self.assertEqual(self.ev("ExtraTrees:carpentry")["confidence"],"medium")
