from pathlib import Path

import pytest

from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_item_rules import normalize_recipe_script_expression, split_recipe_expression
from app.services.recipe_service import RecipeService
from app.storage.zs_storage import ZsStorage


@pytest.mark.parametrize(
    ('recipe_type', 'source'),
    [
        ('ct_shaped', 'recipes.addShaped(<minecraft:planks> * 4, [[<minecraft:log>]]);'),
        ('ct_shapeless', 'recipes.addShapeless(<minecraft:planks> * 4, [<minecraft:log>]);'),
        ('avaritia_extreme_shaped', 'mods.avaritia.ExtremeCrafting.addShaped(<minecraft:planks> * 4, [[<minecraft:log>]]);'),
    ],
)
def test_normal_output_quantity_round_trips_through_storage(tmp_path: Path, recipe_type: str, source: str):
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    path = scripts / f'{recipe_type}.zs'
    path.write_text(source + '\n', encoding='utf-8')

    parser = RecipeParser()
    storage = ZsStorage(scripts)
    storage.scan()
    recipe = storage.list_recipes()[0]
    assert recipe.recipe_type == recipe_type
    assert recipe.output.raw == '<minecraft:planks>'
    assert recipe.output.quantity == 4

    service = RecipeService(storage, parser)
    rendered = service.render_recipe(recipe)
    assert '<minecraft:planks> * 4' in rendered
    storage.save_existing(recipe.recipe_uid, rendered)
    reread = storage.get_recipe(recipe.recipe_uid)
    assert reread.output.raw == '<minecraft:planks>'
    assert reread.output.quantity == 4
    assert '<minecraft:planks> * 4' in path.read_text(encoding='utf-8')


def test_explicit_output_amount_applies_to_every_recipe_type_without_double_quantity():
    parser = RecipeParser()
    service = RecipeService(None, parser)
    for recipe_type in ('ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped', 'hypercube', 'cubixcraft_shaped'):
        original = service.create_recipe(recipe_type, '<minecraft:planks> * 9', output_amount=4)
        assert original.output.quantity == 4
        if recipe_type in {'ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped'}:
            assert original.output.raw == '<minecraft:planks>'
        else:
            assert original.output.raw.endswith('> * 4')
        rendered = service.render_recipe(original)
        assert rendered.count('<minecraft:planks> * 4') == 1
        assert '<minecraft:planks> * 4 *' not in rendered

        updated = service.update_recipe(
            original,
            '<minecraft:planks> * 12',
            [[None]],
            None,
            recipe_type=recipe_type,
            output_amount=3,
        )
        assert updated.output.quantity == 3
        if recipe_type in {'ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped'}:
            assert updated.output.raw == '<minecraft:planks>'
        else:
            assert updated.output.raw.endswith('> * 3')
        assert '<minecraft:planks> * 3 *' not in service.render_recipe(updated)


def test_remove_template_never_receives_output_quantity():
    parser = RecipeParser()
    service = RecipeService(None, parser)
    recipe = parser.parse('recipes.addShaped(<minecraft:planks> * 4, [[<minecraft:log>]]);').recipe
    recipe.remove_template = 'recipes.remove({output});'
    rendered = service.render_recipe(recipe)
    assert 'recipes.remove(<minecraft:planks>);' in rendered
    assert 'recipes.remove(<minecraft:planks> * 4);' not in rendered


def test_projectred_pipe_namespaces_and_hypercube_alternatives_are_preserved():
    parser = RecipeParser()
    recipe = parser.parse(
        'recipes.addShaped(<ProjRed|Illumination:lamp> * 2, [[<ProjRed|Core:wire>]]);'
    ).recipe
    assert recipe.output.canonical_modid == 'ProjRed|Illumination'
    assert recipe.output.quantity == 2
    assert recipe.matrix[0][0].item.canonical_modid == 'ProjRed|Core'
    expression = '<ProjRed|Core:wire> | <minecraft:stone>'
    assert split_recipe_expression(expression) == ['<ProjRed|Core:wire>', '<minecraft:stone>']
    assert normalize_recipe_script_expression(expression) == expression
    assert parser._is_hypercube_expression(expression)
