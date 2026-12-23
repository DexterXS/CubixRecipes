"""Small curated mod-family map, not a runtime dependency graph.

Namespace spelling is preserved in relationship targets as used in the active
catalogue/game snapshot (Minecraft 1.7.10 HiTech). No prefix/substring guess
for unknown mods. Relationships describe familiar content ecosystems or
explicitly named integration; they do not prove an installed load dependency.
"""
from __future__ import annotations

# namespace -> (domain, family, relation, parent namespaces, related namespaces)
_ROWS: dict[str, tuple] = {}


def _add(ids, domain, family=None, relation='standalone', parents=(), related=()):
    for mod in ids.split():
        _ROWS[mod.casefold()] = (domain, family, relation, tuple(parents), tuple(related))


# Technology families.
_add('appliedenergistics2', 'technology', 'ae2', 'base')
_add('ae2fc ae2stuff', 'technology', 'ae2', 'addon', ('appliedenergistics2',))
_add('IC2', 'technology', 'ic2', 'base')
_add('AFSU AdvancedSolarPanel GraviSuite IC2NuclearControl', 'technology', 'ic2', 'addon', ('IC2',))
_add('ThermalFoundation', 'technology', 'thermal', 'base', (), ('CoFHCore',))
_add('ThermalExpansion ThermalDynamics', 'technology', 'thermal', 'module', ('ThermalFoundation',), ('CoFHCore',))
_add('RedstoneArsenal', 'equipment', 'thermal', 'companion', (), ('ThermalFoundation','CoFHCore'))
_add('thermal_additions', 'technology', 'thermal', 'companion', (), ('ThermalFoundation','ThermalExpansion'))
_add('CoFHCore', 'library', 'thermal', 'module', (), ('ThermalFoundation',))
_add('EnderIO', 'technology', 'ender_io', 'base')
_add('endercore', 'library', 'ender_io', 'module', (), ('EnderIO',))
_add('DraconicEvolution', 'technology', 'draconic_evolution', 'base')
_add('draconicevolution_expansion draconicrevolt', 'technology', 'draconic_evolution', 'companion', (), ('DraconicEvolution',))
_add('BrandonsCore', 'library', 'draconic_evolution', 'companion', (), ('DraconicEvolution',))
_add('BigReactors ImmersiveEngineering energyadditions', 'technology')
_add('IronChest', 'storage')

# Forestry, Binnie and bees.
_add('Forestry', 'bees', 'forestry', 'base')
_add('BinnieCore', 'library', 'forestry', 'module', (), ('Forestry',))
_add('ExtraBees Genetics', 'bees', 'forestry', 'addon', ('Forestry',), ('BinnieCore',))
_add('ExtraTrees Botany', 'agriculture', 'forestry', 'addon', ('Forestry',), ('BinnieCore',))
_add('gendustry', 'bees', 'forestry', 'addon', ('Forestry',))
_add('MagicBees', 'bees', 'forestry', 'addon', ('Forestry',), ('Thaumcraft',))

# Magic and crafting ecosystems. Missing from this snapshot is not missing
# from the mapping; these known namespaces may be present on Mobile.
_add('Thaumcraft', 'magic', 'thaumcraft', 'base')
_add('ThaumicTinkerer ThaumicHorizons forbiddenmagic ThaumicExploration', 'magic', 'thaumcraft', 'addon', ('Thaumcraft',))
_add('Botania witchery AWWayofTime bloodmagic', 'magic')
_add('magicalcrops', 'agriculture')
_add('TConstruct', 'crafting', 'tinkers_construct', 'base')
_add('ExtraTiC', 'crafting', 'tinkers_construct', 'addon', ('TConstruct',))
_add('Mantle', 'library', 'tinkers_construct', 'companion', (), ('TConstruct',))
_add('Avaritia', 'crafting', 'avaritia', 'base')
_add('universalsingularities', 'crafting', 'avaritia', 'addon', ('Avaritia',))
_add('contenttweaker', 'crafting')

# Redstone / utility / world.
_add('ProjRed|Core', 'redstone', 'project_red', 'base')
_add('ProjRed|Compatibility ProjRed|Integration ProjRed|Transmission', 'redstone', 'project_red', 'module', ('ProjRed|Core',))
_add('ProjRed|Illumination', 'decoration', 'project_red', 'module', ('ProjRed|Core',))
_add('ExtraUtilities', 'utility', 'extra_utilities', 'base')
_add('ArchitectureCraft ForgeMicroblock betterbuilderswands', 'building')
_add('chisel', 'decoration')
_add('BiomesOPlenty betterend betternether NetherOres', 'exploration')
_add('Aroma1997Core', 'library', 'aroma', 'base')
_add('Aroma1997sDimension', 'exploration', 'aroma', 'module', ('Aroma1997Core',))
_add('farmersdelight', 'agriculture')
_add('Baubles', 'equipment')
_add('UniDict', 'utility')
_add('betterquesting', 'progression', 'better_questing', 'base')
_add('bq_standard', 'progression', 'better_questing', 'addon', ('betterquesting',))
_add('customnpcs', 'progression')
_add('minecraft', 'vanilla', 'minecraft', 'base')

# Cubix-specific integration namespaces explicitly identify companion content
# names. Mark them as integrations, not as asserted runtime dependencies.
_add('cubix_ae cubixaespawners', 'technology', 'ae2', 'companion', (), ('appliedenergistics2',))
_add('cubixae_forestry', 'technology', 'ae2', 'companion', (), ('appliedenergistics2','Forestry'))
_add('ic2_energistics', 'technology', 'ae2', 'companion', (), ('appliedenergistics2','IC2'))
_add('te_energistics', 'technology', 'ae2', 'companion', (), ('appliedenergistics2','ThermalExpansion','ThermalFoundation'))
_add('eio_energistics', 'technology', 'ae2', 'companion', (), ('appliedenergistics2','EnderIO'))
_add('tconstruct_energistics', 'technology', 'ae2', 'companion', (), ('appliedenergistics2','TConstruct'))
_add('cubixforestryadditions', 'bees', 'forestry', 'companion', (), ('Forestry',))
_add('cubixenderio', 'technology', 'ender_io', 'companion', (), ('EnderIO',))
_add('cubixavaritia', 'crafting', 'avaritia', 'companion', (), ('Avaritia',))
_add('cubix_etxra_utilities', 'utility', 'extra_utilities', 'companion', (), ('ExtraUtilities',))
_add('cubix_crops', 'agriculture', 'cubix', 'companion', (), ('magicalcrops',))

# Named content modules of the Cubix ecosystem are curated by broad direction.
# They are not inferred to depend on cubixcore or any other namespace.
_add('cubixcore', 'library', 'cubix', 'base')
_add('zcubixlib', 'library', 'cubix', 'module')
_add('cubixcraft cubixhypercube', 'crafting', 'cubix', 'module')
_add('cubixindustries cubixtransmitters cubixcollectors', 'technology', 'cubix', 'module')
_add('cubix_builder', 'building', 'cubix', 'module')
_add('cubix_chunk_loader cubixdetector cubixutilities', 'utility', 'cubix', 'module')
_add('cubixbackpack cubixinfinityenderchest', 'storage', 'cubix', 'module')
_add('cubix_crypto cubix_trading', 'economy', 'cubix', 'module')
_add('cubix_jobs cbx_kitstart cubixbestiary cubixrpg cubixnpcdropper', 'progression', 'cubix', 'module')
_add('cubixarmory cubixsettools', 'equipment', 'cubix', 'module')
_add('cubixfish', 'agriculture', 'cubix', 'module')
_add('cubixbiometweaker', 'exploration', 'cubix', 'module')
_add('cubixdeco cubiximg cubixradio cubixtoys', 'decoration', 'cubix', 'module')

# Short or ambiguous custom namespaces (e.g. emg, opframe) stay unknown.
CANONICAL_NAMES: dict[str, str] = {
    # Correct casing of relationship endpoints. This table is only for
    # canonical link spelling; active catalogue names are used when present.
    name.casefold(): name for name in (
        'appliedenergistics2','IC2','Forestry','BinnieCore','Thaumcraft',
        'CoFHCore','ThermalFoundation','ThermalExpansion','ThermalDynamics',
        'EnderIO','DraconicEvolution','TConstruct','Avaritia','ProjRed|Core',
        'ExtraUtilities','Aroma1997Core','betterquesting','magicalcrops',
    )
}


def mod_profile(mod_id: str, catalogue_mods: dict[str,str] | None = None) -> dict:
    key = mod_id.casefold()
    found = _ROWS.get(key)
    if found is None:
        return {'id':mod_id,'domain':None,'family':None,'relation':'unknown',
                'parent_mods':[],'related_mods':[],'source':'unknown','relationship_note':'Unknown namespace; no relationship inferred.'}
    domain,family,relation,parents,related = found
    names=catalogue_mods or {}
    def actual(value):
        return names.get(value.casefold(), CANONICAL_NAMES.get(value.casefold(),value))
    # Give a base mod visibility of its known installed companions too.
    # Reverse links remain descriptive (not dependencies), and only include
    # namespaces from the current catalogue snapshot.
    reverse=[candidate for candidate in names if candidate in _ROWS and any(
        linked.casefold()==key for linked in (*_ROWS[candidate][3], *_ROWS[candidate][4]))]
    relationship_targets={value.casefold():actual(value) for value in (*related,*reverse) if value.casefold()!=key}
    for parent in parents:
        relationship_targets.pop(parent.casefold(),None)
    return {'id':mod_id,'domain':domain,'family':family,'relation':relation,
            'parent_mods':[actual(value) for value in parents],
            'related_mods':sorted(relationship_targets.values(),key=str.casefold),
            'source':'curated','relationship_note':'Curated content ecosystem; relationships are not verified runtime dependencies.'}


def mod_tags(profile: dict) -> list[str]:
    return ([f'domain:{profile["domain"]}'] if profile['domain'] else []) + (
        [f'mod_family:{profile["family"]}'] if profile['family'] else [])
