from __future__ import annotations

import pytest

from app.api.schemas import CreateRecipeRequest, SaveAsRequest, UpdateRecipeRequest
from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_service import RecipeService
from app.storage.zs_storage import ZsStorage


FACE = '[[null, null, null], [null, null, null], [null, null, null]]'


def _source(parameter: int | None = 20) -> str:
    faces = [
        '[[<minecraft:stone> * 2, null, null], [null, <minecraft:book>.withTag({foo:1}) * 64, null], [null, null, null]]',
        FACE,
        FACE,
        FACE,
        FACE,
        FACE,
    ]
    suffix = f', {parameter}' if parameter is not None else ''
    return (
        'mods.cubixhypercube.CubeWorkbench.addRecipe(<IC2:blockAlloy> * 16, [ // front\n'
        + ', // face\n'.join(faces)
        + f', // bottom\n]{suffix});'
    )


def test_parse_hypercube_comments_flattens_six_faces_and_quantities():
    recipe = RecipeParser().parse(_source(20)).recipe

    assert recipe is not None
    assert recipe.recipe_type == 'hypercube'
    assert (recipe.grid_h, recipe.grid_w) == (18, 3)
    assert recipe.cube_parameter == 20
    assert recipe.output.raw == '<IC2:blockAlloy> * 16'
    assert recipe.output.quantity == 16
    assert recipe.matrix[0][0].item.quantity == 2
    assert recipe.matrix[1][1].item.quantity == 64
    assert recipe.matrix[3][0].raw is None


def test_hypercube_parameter_defaults_to_config_sentinel():
    source = _source(None)
    recipe = RecipeParser().parse(source).recipe
    assert recipe is not None
    assert recipe.cube_parameter == 0


def test_hypercube_rejects_out_of_range_slot_quantity():
    parser = RecipeParser()
    for quantity in (0, 65):
        with pytest.raises(ValueError, match='between 1 and 64'):
            parser.parse_item_ref(f'<minecraft:stone> * {quantity}')


def test_hypercube_render_round_trip_keeps_faces_parameter_and_counts():
    parser = RecipeParser()
    recipe = parser.parse(_source(37)).recipe
    rendered = RecipeService(None, parser).render_recipe(recipe)

    assert '// front' in rendered
    assert '// bottom' in rendered
    assert rendered.endswith('], 37);')
    round_trip = parser.parse(rendered).recipe
    assert round_trip is not None
    assert round_trip.cube_parameter == 37
    assert round_trip.matrix[0][0].item.quantity == 2
    assert round_trip.output.quantity == 16


def test_hypercube_save_as_rescans_flat_matrix(tmp_path):
    scripts = tmp_path / 'scripts'
    storage = ZsStorage(scripts)
    storage.scan()
    parser = RecipeParser()
    recipe = parser.parse(_source(20)).recipe
    target = scripts / 'hypercube.zs'

    uid = storage.save_as(RecipeService(storage, parser).render_recipe(recipe), target.name)

    saved = storage.get_recipe(uid)
    assert saved.recipe_type == 'hypercube'
    assert len(saved.matrix) == 18
    assert saved.cube_parameter == 20
    assert target.read_text(encoding='utf-8').count('CubeWorkbench.addRecipe') == 1


def test_hypercube_api_schemas_accept_18_by_3_and_cube_parameter():
    create = CreateRecipeRequest(templateType='hypercube', grid=18, cube_parameter=24)
    update = UpdateRecipeRequest(recipe_type='hypercube', output_raw='<m:o>', matrix=[[None] * 3 for _ in range(18)], cube_parameter=25)
    save_as = SaveAsRequest(recipe_uid='x', recipe_type='hypercube', output_raw='<m:o>', matrix=[[None] * 3 for _ in range(18)], target_path='x.zs', cube_parameter=26)

    assert (create.grid, create.cube_parameter) == (18, 24)
    assert update.cube_parameter == 25
    assert save_as.cube_parameter == 26


def test_hypercube_rotatable_round_trip_and_ticks_clamp():
    parser = RecipeParser()
    recipe = parser.parse(_source(40000)[:-2] + ', true);').recipe
    assert recipe is not None
    assert recipe.cube_parameter == 32767
    assert recipe.cube_rotatable is True
    rendered = RecipeService(None, parser).render_recipe(recipe)
    assert rendered.endswith('], 32767, true);')
    reread = parser.parse(rendered).recipe
    assert reread.cube_rotatable is True


def test_hypercube_missing_faces_and_rows_are_padded_with_empty_cells():
    parser = RecipeParser()
    face = '[[<minecraft:iron_ingot>], [null]]'
    source = 'mods.cubixhypercube.CubeWorkbench.addRecipe(<minecraft:diamond>, [' + face + ']);'

    recipe = parser.parse(source).recipe
    assert recipe is not None
    assert (recipe.grid_h, recipe.grid_w) == (18, 3)
    assert recipe.matrix[0][0].raw == '<minecraft:iron_ingot>'
    assert recipe.matrix[0][1].raw is None
    assert recipe.matrix[1][0].raw is None
    assert recipe.matrix[3][0].raw is None


def test_hypercube_alternatives_and_modifiers_are_preserved():
    parser = RecipeParser()
    source = _source(20).replace('<minecraft:stone> * 2', '<minecraft:stone> * 2 | <minecraft:dirt> * 3').replace('<minecraft:book>.withTag({foo:1}) * 64', '<minecraft:book>.withTag({foo:1}).reuse() * 4')
    recipe = parser.parse(source).recipe
    assert recipe is not None
    assert recipe.matrix[0][0].item is None
    assert recipe.matrix[0][0].raw == '<minecraft:stone> * 2 | <minecraft:dirt> * 3'
    rendered = RecipeService(None, parser).render_recipe(recipe)
    assert '<minecraft:stone> * 2 | <minecraft:dirt> * 3' in rendered
    assert '.reuse() * 4' in rendered


def test_hypercube_energy_nbt_is_removed_per_alternative():
    parser = RecipeParser()
    source = _source(20).replace('<minecraft:stone> * 2', '<IC2:itemBatCrystal:1>.withTag({charge:100,keep:2}) * 2 | <minecraft:stone> * 3')
    recipe = parser.parse(source).recipe
    rendered = RecipeService(None, parser).render_recipe(recipe)
    assert '<IC2:itemBatCrystal:*>.withTag({keep:2}) * 2' in rendered
    assert 'charge:100' not in rendered
    assert '<minecraft:stone> * 3' in rendered


@pytest.mark.parametrize('expression', [
    '| <minecraft:stone>',
    '<minecraft:stone> |',
    '<minecraft:stone>.withTag(foo)',
    '<minecraft:stone>.withTag({foo:1}); recipes.remove(<minecraft:dirt>)',
    '<minecraft:stone>.withTag({foo:(1)})',
])
def test_hypercube_rejects_unsafe_or_empty_expression(expression):
    parser = RecipeParser()
    source = _source(20).replace('<minecraft:stone> * 2', expression)
    with pytest.raises(ValueError):
        parser.parse(source)


def test_hypercube_uses_cube_workbench_remove_and_validates_output():
    parser = RecipeParser()
    source = (
        'mods.cubixhypercube.CubeWorkbench.remove(<minecraft:diamond>);\n'
        'mods.cubixhypercube.CubeWorkbench.addRecipe(<minecraft:diamond>, []);'
    )
    recipe = parser.parse(source).recipe
    assert recipe is not None
    assert recipe.remove_template == 'mods.cubixhypercube.CubeWorkbench.remove(<minecraft:diamond>);'
    assert RecipeService(None, parser).render_recipe(recipe).startswith(
        'mods.cubixhypercube.CubeWorkbench.remove(<minecraft:diamond>);'
    )

    with pytest.raises(ValueError, match='match the recipe output'):
        RecipeService(None, parser).render_remove_template(
            'mods.cubixhypercube.CubeWorkbench.remove(<minecraft:iron>);', recipe
        )


def test_hypercube_rejects_wildcard_output():
    with pytest.raises(ValueError, match='wildcard'):
        RecipeParser().parse(_source(20).replace('<IC2:blockAlloy>', '<IC2:blockAlloy:*>'))


@pytest.mark.parametrize('bad_output', ['<minecraft:stone> | <minecraft:dirt>', '<ore:ingotIron>', '<minecraft:stone>.reuse()', '<minecraft:stone>.withTag({foo:1}); recipes.remove(<minecraft:dirt>)'])
def test_hypercube_output_requires_one_concrete_safe_item(bad_output):
    with pytest.raises(ValueError):
        RecipeParser().build_recipe_from_matrix('hypercube', bad_output, [[None]])
