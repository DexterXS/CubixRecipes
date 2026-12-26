from copy import deepcopy

import pytest

from app.machines.adapters import adapter_catalog, render_machine_recipe
from app.machines.adapter_registry import OPERATIONS
from app.machines.model import validate_template, validate_adapter_binding, validate_values


def get(op_id):
    return next(template for template in adapter_catalog() if template['id'] == op_id)


def item(code, count=1, **extra):
    return {'type': 'item', 'code': code, 'count': count, **extra}


def fluid(code, count):
    return {'type': 'fluid', 'code': code, 'count': count}


def test_registry_is_unique_fresh_and_domain_validated():
    first = adapter_catalog()
    assert len(first) == len({x['id'] for x in first}) == len(OPERATIONS)
    for template in first:
        validate_adapter_binding(validate_template(template))
    first[0]['slots'][0]['label'] = 'edited'
    assert adapter_catalog()[0]['slots'][0]['label'] != 'edited'


def test_observed_signature_shapes_with_synthetic_items():
    assert render_machine_recipe(get('ic2.compressor'), {
        'input': item('fixturemod:powder', 9),
        'output': item('fixturemod:compressed'),
    }) == 'mods.ic2.Compressor.addRecipe(<fixturemod:compressed>, <fixturemod:powder> * 9);\n'
    assert render_machine_recipe(get('ic2.metal_rolling'), {
        'input': item('minecraft:diamond_block'), 'output': item('fixturemod:plate'),
    }) == 'mods.ic2.MetalFormer.addRollingRecipe(<fixturemod:plate>, <minecraft:diamond_block>);\n'
    assert render_machine_recipe(get('thermal.smelter'), {
        'energy': 800, 'input': item('IC2:itemIngot'), 'input2': item('minecraft:gold_ingot'),
        'output': item('fixturemod:alloy'), 'secondary': item('ThermalExpansion:material:514'),
        'chance': 25,
    }) == 'mods.thermalexpansion.Smelter.addRecipe(800, <IC2:itemIngot>, <minecraft:gold_ingot>, <fixturemod:alloy>, <ThermalExpansion:material:514>, 25);\n'
    assert render_machine_recipe(get('vanilla.furnace'), {
        'input': item('fixturemod:dust'), 'output': item('fixturemod:ingot'), 'xp': 1,
    }) == 'furnace.addRecipe(<fixturemod:ingot>, <fixturemod:dust>, 1.0);\n'


def test_fluid_multi_outputs_and_time():
    assert render_machine_recipe(get('thermal.transposer_extract'), {
        'energy': 2000, 'input': item('minecraft:leaves'), 'fluidOutput': fluid('water', 50),
        'secondary': item('minecraft:stick'), 'chance': 100,
    }) == 'mods.thermalexpansion.Transposer.addExtractRecipe(2000, <minecraft:leaves>, <liquid:water> * 50, <minecraft:stick>, 100);\n'
    assert render_machine_recipe(get('ic2.ore_washer'), {
        'outputs': [item('minecraft:wheat'), item('minecraft:wheat_seeds')], 'input': item('minecraft:bread'), 'water': 1000,
    }) == 'mods.ic2.OreWasher.addRecipe([<minecraft:wheat>, <minecraft:wheat_seeds>], <minecraft:bread>, 1000);\n'
    assert render_machine_recipe(get('immersive.blast_furnace'), {
        'input': item('ImmersiveEngineering:material:11'), 'output': item('ImmersiveEngineering:material:12'), 'time': 4800,
        'slag': item('ImmersiveEngineering:material:13'),
    }) == 'mods.immersiveengineering.BlastFurnace.addRecipe(<ImmersiveEngineering:material:12>, <ImmersiveEngineering:material:11>, 4800, <ImmersiveEngineering:material:13>);\n'
    assert render_machine_recipe(get('thermal.furnace'), {
        'input': item('minecraft:obsidian'), 'output': item('minecraft:netherrack'), 'energy': 16000,
    }).startswith('mods.thermalexpansion.Furnace.addRecipe(')


def test_all_registered_operations_render_with_only_supported_typed_values():
    for op in OPERATIONS:
        template = get(op.id)
        values = {}
        for field in op.fields:
            if not field.required:
                continue
            values[field.id] = {
                'item': item('minecraft:stone'), 'fluid': fluid('water', 100),
                'item_list': [item('minecraft:stick')], 'fluid_list': [fluid('water', 100)],
                'int': 5, 'float': 0.5,
            }[field.kind]
        valid = validate_values(values, validate_template(template))
        script = render_machine_recipe(template, valid)
        if op.format == 'xml':
            assert '<AlloySmelterRecipes>' in script and '</AlloySmelterRecipes>' in script
            continue
        assert script.startswith(op.call + '(') and script.endswith(');\n')
        assert '{' not in script and 'remove' not in script


def test_energy_nbt_stripped_and_other_tags_preserved_input():
    code = render_machine_recipe(get('ic2.compressor'), {
        'input': item('IC2:itemBatCrystal:1', nbt='{charge: 600, custom: "kept", nested: {energy: 100, marker: 2}}'),
        'output': item('minecraft:stone'),
    })
    assert '<IC2:itemBatCrystal:*>.withTag({custom: "kept", nested: {marker: 2}})' in code
    assert 'charge:' not in code and 'energy:' not in code


@pytest.mark.parametrize('bad_nbt', [
    '{x: 1}); print("inject"); //',
    '{x: arbitraryFunction()}',
    '{x: {y: 1}, x: 2}',
    '{x: 1; y: 2}',
])
def test_nbt_is_literal_not_executable(bad_nbt):
    with pytest.raises(ValueError):
        render_machine_recipe(get('ic2.compressor'), {
            'input': item('minecraft:stone', nbt=bad_nbt),
            'output': item('minecraft:dirt'),
        })


@pytest.mark.parametrize('output', [
    item('minecraft:stone:*'),
    item('minecraft:stone:32767'),
    item('minecraft:stone:032767'),
    item('minecraft:stone', nbt='{charge: 1}'),
    item('minecraft:stone', count=65),
    item('minecraft:stone>); print(1); <minecraft:dirt'),
])
def test_invalid_output_ref_rejected(output):
    with pytest.raises(ValueError):
        render_machine_recipe(get('vanilla.furnace'), {'input': item('minecraft:dirt'), 'output': output})


@pytest.mark.parametrize('bad', [
    {'secondary': item('minecraft:gold_ingot')}, {'chance': 30},
    {'secondary': item('minecraft:gold_ingot'), 'chance': 101},
    {'secondary': item('minecraft:gold_ingot'), 'chance': 0.5},
    {'unsupported': 1}, {'energy': True}, {'energy': 2.5}, {'energy': -1},
])
def test_optional_pairs_and_numeric_contract(bad):
    values = {'energy': 100, 'input': item('minecraft:coal'), 'output': item('minecraft:stone'), **bad}
    with pytest.raises(ValueError):
        render_machine_recipe(get('thermal.pulverizer'), values)


def test_cannot_execute_user_templates_or_guess_removal():
    valid = get('ic2.compressor')
    values = {'input': item('minecraft:stone'), 'output': item('minecraft:dirt')}
    for kind in ('custom', 'legacy'):
        modified = deepcopy(valid)
        modified['adapter']['kind'] = kind
        with pytest.raises(ValueError):
            render_machine_recipe(modified, values)
    modified = deepcopy(valid)
    modified['adapter']['template'] += '\nprint("inject");'
    with pytest.raises(ValueError):
        render_machine_recipe(modified, values)
    with pytest.raises(ValueError):
        render_machine_recipe(valid, values, mode='replace')
    modified = deepcopy(valid)
    modified['slots'][0]['x'] += 2
    modified['slots'][0]['label'] = 'Своя подпись'
    assert render_machine_recipe(modified, values) == render_machine_recipe(valid, values)


def test_replace_smelter_uses_old_inputs_before_new_addition():
    previous = {
        'energy': 800, 'input': item('minecraft:sand'), 'input2': item('minecraft:gravel'),
        'output': item('minecraft:glass'),
    }
    new = {**previous, 'input': item('minecraft:dirt'), 'output': item('minecraft:stone')}
    assert render_machine_recipe(get('thermal.smelter'), new, mode='replace', old_values=previous) == (
        'mods.thermalexpansion.Smelter.removeRecipe(<minecraft:sand>, <minecraft:gravel>);\n'
        'mods.thermalexpansion.Smelter.addRecipe(800, <minecraft:dirt>, <minecraft:gravel>, <minecraft:stone>);\n'
    )


@pytest.mark.parametrize('bad_input', [
    item('minecraft:sand:*'), item('minecraft:sand:32767'),
    item('minecraft:sand:032767'),
    item('minecraft:sand', 2), item('minecraft:sand', nbt='{x: 1}'),
])
def test_replace_refuses_ambiguous_old_keys(bad_input):
    new = {'energy': 100, 'input': item('minecraft:sand'), 'output': item('minecraft:glass')}
    old = {**new, 'input': bad_input}
    with pytest.raises(ValueError):
        render_machine_recipe(get('thermal.furnace'), new, mode='replace', old_values=old)


def test_replace_requires_previous_recipe_and_proven_remove_api():
    new = {'energy': 100, 'input': item('minecraft:sand'), 'output': item('minecraft:glass')}
    with pytest.raises(ValueError):
        render_machine_recipe(get('thermal.furnace'), new, mode='replace')
    with pytest.raises(ValueError):
        render_machine_recipe(get('thermal.furnace'), new, mode='replace', old_values={'input': new['input']})
    old_ic2 = {'input': new['input'], 'output': new['output']}
    with pytest.raises(ValueError):
        render_machine_recipe(get('ic2.compressor'), old_ic2, mode='replace', old_values=old_ic2)


def test_replace_fluid_fill_uses_previous_fluid():
    new = {
        'energy': 2000, 'input': item('minecraft:glass_bottle'), 'output': item('minecraft:water_bucket'),
        'fluid': fluid('water', 100),
    }
    old = {**new, 'fluid': fluid('lava', 250)}
    assert render_machine_recipe(get('thermal.transposer_fill'), new, mode='replace', old_values=old).startswith(
        'mods.thermalexpansion.Transposer.removeFillRecipe(<minecraft:glass_bottle>, <liquid:lava> * 250);\n'
    )
