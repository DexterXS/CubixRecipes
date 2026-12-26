from xml.etree import ElementTree as ET

import pytest

from app.machines.adapters import adapter_catalog, adapter_export_metadata, render_machine_recipe


def template():
    return next(t for t in adapter_catalog() if t['id'] == 'enderio.alloy_smelter_xml')


def item(code, count=1, **more):
    return {'type': 'item', 'code': code, 'count': count, **more}


def values():
    return {'energy': 5000, 'input': item('minecraft:obsidian', 4),
            'output': item('EnderIO:blockFusedQuartz:2', 3)}


def test_xml_exact_input_and_output_deterministic():
    xml = render_machine_recipe(template(), values())
    root = ET.fromstring(xml)
    assert root.tag == 'AlloySmelterRecipes'
    recipe = root.find('./recipeGroup/recipe')
    assert recipe is not None and recipe.attrib['energyCost'] == '5000'
    assert recipe.find('./input/itemStack').attrib == {
        'modID': 'minecraft', 'itemName': 'obsidian', 'itemMeta': '0', 'number': '4',
    }
    assert recipe.find('./output/itemStack').attrib == {
        'modID': 'EnderIO', 'itemName': 'blockFusedQuartz', 'itemMeta': '2', 'number': '3',
    }
    assert xml == render_machine_recipe(template(), values())
    metadata = adapter_export_metadata(template())
    assert metadata['format'] == 'xml' and metadata['filename'] == 'AlloySmelterRecipes_User.xml'
    assert 'recipeGroup' in metadata['warnings'][0]
    assert 'Do not overwrite other groups' in xml


def test_xml_three_inputs_and_optional_xp():
    v = {**values(), 'input2': item('minecraft:iron_ingot', 2),
         'input3': item('minecraft:gold_ingot'), 'xp': 0.5}
    recipe = ET.fromstring(render_machine_recipe(template(), v)).find('./recipeGroup/recipe')
    assert len(recipe.findall('./input/itemStack')) == 3
    assert recipe.find('./output/itemStack').attrib['exp'] == '0.5'
    v.pop('input2')
    assert len(ET.fromstring(render_machine_recipe(template(), v)).findall('./recipeGroup/recipe/input/itemStack')) == 2


@pytest.mark.parametrize('bad', [
    {'input': item('minecraft:obsidian:*')},
    {'input': item('minecraft:obsidian:32767')},
    {'input': item('minecraft:obsidian', nbt='{x: 1}')},
    {'output': item('EnderIO:blockFusedQuartz:2', nbt='{charge: 20}')},
    {'input': item('minecraft:obsidian" /><evil')},
    {'input2': item('minecraft:obsidian')},
    {'xp': 1.1}, {'energy': 0},
])
def test_xml_rejects_ambiguous_values_and_unsafe_input(bad):
    with pytest.raises(ValueError):
        render_machine_recipe(template(), {**values(), **bad})


def test_xml_never_claims_replacement_support():
    with pytest.raises(ValueError):
        render_machine_recipe(template(), values(), mode='replace', old_values=values())
