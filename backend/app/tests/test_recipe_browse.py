from pathlib import Path

from app.api.routes import create_app


def _all_routes(app):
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


def test_recipe_browse_paginates_and_counts_stations_without_mutation(tmp_path: Path):
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    hyper_faces = ', '.join('[[<minecraft:stone>, null, null], [null, null, null], [null, null, null]]' for _ in range(6))
    source = '\n'.join([
        'recipes.addShaped(<minecraft:torch>, [[<minecraft:coal>, <minecraft:stick>], [null, null]]);',
        'recipes.addShaped(<minecraft:chest>, [[<minecraft:planks>, <minecraft:planks>, <minecraft:planks>], [null, null, null], [null, null, null]]);',
        'recipes.addShapeless(<minecraft:bread>, [<minecraft:wheat>, <minecraft:wheat>, <minecraft:wheat>, <minecraft:wheat>]);',
        f'mods.cubixhypercube.CubeWorkbench.addRecipe(<minecraft:diamond>, [{hyper_faces}]);',
        'mods.avaritia.ExtremeCrafting.addShaped(<minecraft:nether_star>, [[<minecraft:diamond>]]);',
        'mods.cubixcraft.Astral.addRecipe("resonant", <minecraft:emerald> * 128, [[<minecraft:stone>]]);',
        'recipes.addShaped(<TestMod:widget>, [[<minecraft:stone>]]);',
    ])
    recipe_file = scripts / 'browse.zs'
    recipe_file.write_text(source + '\n', encoding='utf-8')
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    settings_route = next(
        route.endpoint for route in _all_routes(app)
        if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set())
    )
    settings_route(type('SettingsRequest', (), {'model_dump': lambda self=None: {
        'scripts_dir': str(scripts), 'mods_dir': '', 'assets_dir': '', 'recipe_db_path': '',
        'extra_icon_sources': [], 'extra_recipe_sources': [],
    }})())
    browse = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/recipes/browse')

    before = recipe_file.read_text(encoding='utf-8')
    page = browse(station='all', q='', page=1, page_size=2)
    after = recipe_file.read_text(encoding='utf-8')

    assert page['total'] == 7
    assert page['pages'] == 4
    assert len(page['items']) == 2
    assert page['category_counts']['all'] == 7
    assert page['category_counts']['hypercube'] == 1
    assert page['category_counts']['cubixcraft'] == 1
    assert page['category_counts']['avaritia'] == 1
    assert page['category_counts']['crafting'] == 4
    assert page['category_counts']['inventory'] == 3
    assert before == after
    assert {'recipe_uid', 'recipe_type', 'output_raw', 'output_amount', 'recipe_group', 'grid_w', 'grid_h', 'source_path', 'name', 'station', 'eligible'} <= set(page['items'][0])

    inventory = browse(station='inventory', q='', page=1, page_size=100)
    assert inventory['total'] == 3
    assert all(item['eligible'] for item in inventory['items'])

    search = browse(station='all', q='emerald', page=1, page_size=100)
    assert search['total'] == 1
    assert search['items'][0]['output_amount'] == 128
    assert search['items'][0]['recipe_group'] == 'resonant'
    assert search['items'][0]['mod_id'] == 'minecraft'

    # Mod filtering is case-insensitive, is scoped by station, and exposes
    # options from the current q+station result set before the filter.
    crafting_mods = browse(station='CRAFTING', q='', mod_id='', page=1, page_size=100)
    assert crafting_mods['mod_counts']['minecraft'] == 3
    assert crafting_mods['mod_counts']['testmod'] == 1
    testmod = browse(station='crafting', q='', mod_id='TESTMOD', page=1, page_size=100)
    assert testmod['mod_id'] == 'testmod'
    assert testmod['total'] == 1
    assert testmod['items'][0]['mod_id'] == 'testmod'
    assert testmod['category_counts']['all'] == 1
    assert testmod['category_counts']['crafting'] == 1
    assert testmod['category_counts']['inventory'] == 1

    hyper_minecraft = browse(station='HYPERCUBE', q='', mod_id='MINECRAFT', page=1, page_size=100)
    assert hyper_minecraft['total'] == 1
    assert hyper_minecraft['items'][0]['mod_id'] == 'minecraft'
    assert hyper_minecraft['mod_counts'] == {'minecraft': 1}

    second = browse(station='all', q='', page=2, page_size=2)
    assert [item['recipe_uid'] for item in page['items']] == [item['recipe_uid'] for item in browse(station='all', q='', page=1, page_size=2)['items']]
    assert not ({item['recipe_uid'] for item in page['items']} & {item['recipe_uid'] for item in second['items']})
