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


def test_hypercube_parameter_defaults_to_twenty():
    source = _source(None)
    recipe = RecipeParser().parse(source).recipe
    assert recipe is not None
    assert recipe.cube_parameter == 20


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
