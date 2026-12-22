from pathlib import Path
import asyncio
import json
from fastapi import HTTPException

import pytest

from app.api.schemas import CreateRecipeRequest, UpdateRecipeRequest
from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_service import RecipeService
from app.storage.zs_storage import ZsStorage


SOURCE = '''// CubixRecipes:preferred
mods.cubixcraft.Astral.addRecipe("resonant", <minecraft:diamond> * 128,
    [[<minecraft:stone> * 64, <minecraft:book>.withTag({label:"keep"}) * 2]]);
'''


def test_cubixcraft_parse_preserves_group_preferred_amounts_and_pads_grid():
    recipe = RecipeParser().parse(SOURCE).recipe

    assert recipe is not None
    assert recipe.recipe_type == 'cubixcraft_shaped'
    assert recipe.recipe_group == 'resonant'
    assert recipe.preferred is True
    assert (recipe.grid_w, recipe.grid_h) == (9, 9)
    assert recipe.output.quantity == 128
    assert recipe.matrix[0][0].item.quantity == 64
    assert recipe.matrix[0][1].item.quantity == 2
    assert recipe.matrix[0][1].raw.endswith(' * 2')
    assert recipe.matrix[8][8].raw is None


def test_cubixcraft_round_trip_does_not_change_preferred_or_raw_nbt():
    parser = RecipeParser()
    recipe = parser.parse(SOURCE).recipe
    rendered = RecipeService(None, parser).render_recipe(recipe)

    assert rendered.startswith('// CubixRecipes:preferred\nmods.cubixcraft.Astral.addRecipe("resonant"')
    assert '<minecraft:book>.withTag({label:"keep"}) * 2' in rendered
    reread = parser.parse(rendered).recipe
    assert reread.recipe_group == 'resonant'
    assert reread.preferred is True
    assert reread.output.quantity == 128


def test_cubixcraft_large_amount_limit_matches_frontend():
    parser = RecipeParser()
    ok = parser.parse('mods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond> * 1000000000, [[]]);').recipe
    assert ok.output.quantity == 1_000_000_000
    with pytest.raises(ValueError, match='1 and 1000000000'):
        parser.parse('mods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond> * 1000000001, [[]]);')
    with pytest.raises(ValueError, match='complete item token'):
        parser.parse('mods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond>.withTag({charge:1});, [[]]);')
    with pytest.raises(ValueError, match='complete item token'):
        parser.parse('mods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond>, [[<minecraft:stone>.withTag({keep:2}) trailing]]);')


def test_cubixcraft_update_applies_explicit_amount_and_preferred_flag():
    parser = RecipeParser()
    service = RecipeService(None, parser)
    original = parser.parse(SOURCE).recipe
    updated = service.update_recipe(
        original,
        '<minecraft:diamond>',
        [[None]],
        None,
        recipe_type='cubixcraft_shaped',
        recipe_group='common',
        output_amount=256,
        preferred=False,
    )

    assert updated.output.quantity == 256
    assert updated.output.raw == '<minecraft:diamond> * 256'
    assert updated.preferred is False
    assert ' * 256' in service.render_recipe(updated)
    assert 'CubixRecipes:preferred' not in service.render_recipe(updated)


def test_cubixcraft_storage_search_and_save_keeps_other_blocks(tmp_path: Path):
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    path = scripts / 'recipes.zs'
    path.write_text(SOURCE + '\nrecipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);\n', encoding='utf-8')
    storage = ZsStorage(scripts)
    storage.scan()

    matches = storage.search_by_ingredient('<minecraft:stone>')
    assert len(matches) == 1
    cubix = matches[0]
    assert cubix.recipe_type == 'cubixcraft_shaped'
    service = RecipeService(storage, RecipeParser())
    storage.save_existing(cubix.recipe_uid, service.render_recipe(cubix))
    text = path.read_text(encoding='utf-8')
    assert 'mods.cubixcraft.Astral.addRecipe' in text
    assert 'recipes.addShaped(<minecraft:stick>' in text


def test_cubixcraft_schema_is_exposed_as_a_distinct_recipe_type():
    create = CreateRecipeRequest(templateType='cubixcraft_shaped', grid=9, recipe_group='chaos')
    update = UpdateRecipeRequest(recipe_type='cubixcraft_shaped', output_raw='<minecraft:diamond>', matrix=[[None]], recipe_group='common')
    assert create.templateType == 'cubixcraft_shaped'
    assert update.recipe_group == 'common'


def _all_routes(app):
    """Walk FastAPI's included-router wrappers used by the pinned test runtime."""
    pending = list(getattr(app, 'routes', []))
    seen = set()
    while pending:
        route = pending.pop(0)
        if id(route) in seen:
            continue
        seen.add(id(route))
        yield route
        nested = getattr(route, 'original_router', None)
        if nested is not None:
            pending.extend(getattr(nested, 'routes', []))


def test_cubixcraft_create_route_exposes_9x9_contract(tmp_path: Path):
    from app.api.routes import create_app

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    route = next(
        route.endpoint
        for route in _all_routes(app)
        if getattr(route, 'path', '') == '/api/recipes/create'
    )

    payload = route(CreateRecipeRequest(templateType='cubixcraft_shaped', recipe_group='resonant'))

    assert payload['recipe_type'] == 'cubixcraft_shaped'
    assert payload['recipe_group'] == 'resonant'
    assert payload['grid_w'] == 9
    assert payload['grid_h'] == 9
    assert len(payload['matrix']) == 9
    assert all(len(row) == 9 for row in payload['matrix'])


def test_generic_editor_refuses_active_cubix_variant_file(tmp_path: Path):
    from app.api.routes import create_app

    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    recipe_path = scripts / 'recipes.zs'
    recipe_path.write_text(SOURCE, encoding='utf-8')
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    settings_route = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    settings_route(type('SettingsRequest', (), {'model_dump': lambda self=None: {
        'scripts_dir': str(scripts), 'mods_dir': '', 'assets_dir': '', 'recipe_db_path': '',
        'extra_icon_sources': [], 'extra_recipe_sources': [],
    }})())
    route = next(
        route.endpoint
        for route in _all_routes(app)
        if getattr(route, 'path', '') == '/api/recipes/{recipe_uid}'
        and 'PUT' in getattr(route, 'methods', set())
    )
    # This is the same minimal request state supplied by the production
    # middleware; the guard deliberately reads only admin_data_dir.
    admin_data_dir = tmp_path / '.cubixrecipes_admin'
    admin_data_dir.mkdir(exist_ok=True)
    (admin_data_dir / 'cubixcraft_variants.json').write_text(
        '[{"id":"tracked-1","filePath":"' + str(recipe_path).replace('\\', '/') + '","active":true}]',
        encoding='utf-8',
    )
    http_request = type('Request', (), {'state': type('State', (), {'server_context': type('Context', (), {'admin_data_dir': admin_data_dir})()})()})()
    search_route = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/recipes/search')
    uid = search_route(type('SearchRequest', (), {'output_item_raw': '<minecraft:diamond>'})())['matches'][0]['recipe_uid']
    with pytest.raises(HTTPException) as exc:
        route(
            uid,
            UpdateRecipeRequest(
                recipe_type='cubixcraft_shaped',
                output_raw='<minecraft:diamond>',
                matrix=[[None]],
                recipe_group='common',
                output_amount=1,
            ),
            http_request,
        )
    assert exc.value.status_code == 409


def test_cubixcraft_draft_endpoint_is_inactive_and_idempotent(tmp_path: Path):
    from app.api.cubixcraft_variants import save_draft_variant

    admin_data_dir = tmp_path / '.cubixrecipes_admin'
    admin_data_dir.mkdir()
    (tmp_path / 'recipes.zs').write_text('', encoding='utf-8')
    (admin_data_dir / 'cubixcraft_variants.json').write_text(json.dumps([
        {
            'id': 'seed',
            'filePath': str(tmp_path / 'recipes.zs'),
            'output': '<minecraft:stick>',
            'source': 'mods.cubixcraft.Astral.addRecipe("common", <minecraft:stick>, [[]]);',
            'active': True,
        }
    ]), encoding='utf-8')
    source = '// CubixRecipes:preferred\n' + SOURCE.split('\n', 1)[1]

    class Request:
        state = type('State', (), {
            'auth_user': {'role': 'admin', 'email': 'admin@example.com'},
            'server_context': type('Context', (), {'admin_data_dir': admin_data_dir})(),
        })()

        async def json(self):
            return {'filePath': str(tmp_path / 'recipes.zs'), 'output': '<minecraft:diamond>', 'source': source}

    first = asyncio.run(save_draft_variant(Request()))
    second = asyncio.run(save_draft_variant(Request()))
    assert first['created'] is True
    assert first['variant']['active'] is False
    assert first['variant']['preferred'] is True
    assert second['created'] is False
    assert second['variant']['id'] == first['variant']['id']
    assert second['variant']['active'] is False

    class UnsafeRequest(Request):
        async def json(self):
            payload = await super().json()
            payload['source'] += '\nrecipes.addShaped(<minecraft:stick>, [[]]);'
            return payload

    with pytest.raises(HTTPException) as exc:
        asyncio.run(save_draft_variant(UnsafeRequest()))
    assert exc.value.status_code == 400
    stored = json.loads((admin_data_dir / 'cubixcraft_variants.json').read_text(encoding='utf-8'))
    assert len(stored) == 2
