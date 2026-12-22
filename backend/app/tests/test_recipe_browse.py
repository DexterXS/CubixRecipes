from pathlib import Path
import struct
import zlib

from app.api.routes import create_app


def _write_rgba_png(path: Path) -> None:
    """Write a tiny, non-transparent PNG accepted by the icon quality gate."""
    pixels = [(255, 40, 40, 255), (40, 255, 80, 255), (50, 80, 255, 255), (255, 220, 40, 255)]
    rows = [b'\x00' + bytes(sum((list(pixel) for pixel in pixels[row:row + 2]), [])) for row in (0, 2)]

    def chunk(name: bytes, data: bytes) -> bytes:
        body = name + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xFFFFFFFF)

    path.write_bytes(
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', 2, 2, 8, 6, 0, 0, 0))
        + chunk(b'IDAT', zlib.compress(b''.join(rows)))
        + chunk(b'IEND', b'')
    )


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
    catalog_csv = tmp_path / '.cubixrecipes_admin' / 'servers' / 'hitech' / 'itempanel' / 'itempanel.csv'
    catalog_csv.parent.mkdir(parents=True)
    catalog_csv.write_text(
        'Item Name,Display Name,Display EN,Item meta\n'
        'minecraft:emerald,Изумруд,Emerald,0\n'
        'TestMod:widget,Виджет,Widget,0\n',
        encoding='utf-8',
    )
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
    emerald_row = next(item for item in browse(station='all', q='Изумруд', page=1, page_size=100)['items'])
    assert emerald_row['display_ru'] == 'Изумруд'
    assert emerald_row['display_en'] == 'Emerald'
    assert 'icon_url' in emerald_row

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


def test_recipe_browse_searches_catalog_display_names_without_resolving(tmp_path: Path):
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    catalog_csv = tmp_path / '.cubixrecipes_admin' / 'servers' / 'hitech' / 'itempanel' / 'itempanel.csv'
    catalog_csv.parent.mkdir(parents=True)
    catalog_csv.write_text(
        'Item Name,Display Name,Display EN,Item meta\n'
        'TestMod:widget,Виджет,Widget,0\n',
        encoding='utf-8',
    )
    recipe_file = scripts / 'browse.zs'
    recipe_file.write_text('recipes.addShaped(<TestMod:widget>, [[<minecraft:stone>]]);\n', encoding='utf-8')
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

    russian = browse(station='all', q='виджет', page=1, page_size=100)
    english = browse(station='all', q='WIDGET', page=1, page_size=100)
    assert russian['total'] == english['total'] == 1
    assert russian['items'][0]['display_ru'] == 'Виджет'
    assert russian['items'][0]['display_en'] == 'Widget'
    assert russian['items'][0]['mod_id'] == 'testmod'


def test_recipe_browse_returns_real_icon_and_keeps_nbt_and_meta_variants_distinct(tmp_path: Path):
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    admin = tmp_path / '.cubixrecipes_admin' / 'servers' / 'hitech'
    catalog_csv = admin / 'itempanel' / 'itempanel.csv'
    catalog_csv.parent.mkdir(parents=True)
    catalog_csv.write_text(
        'Item Name,Display Name,Display EN,Item meta,NBT Raw\n'
        'TestMod:widget,Обычный виджет,Plain widget,0,\n'
        'TestMod:widget,Мета виджет,Meta widget,1,\n'
        'TestMod:widget,Заряженный виджет,Charged widget,0,"{energy:100}"\n',
        encoding='utf-8',
    )
    icons = admin / 'itempanel_icons'
    icons.mkdir(parents=True)
    _write_rgba_png(icons / 'Обычный виджет.png')
    recipe_file = scripts / 'variants.zs'
    recipe_file.write_text(
        '\n'.join([
            'recipes.addShaped(<TestMod:widget>, [[<minecraft:stone>]]);',
            'recipes.addShaped(<TestMod:widget:1>, [[<minecraft:stone>]]);',
            'recipes.addShaped(<TestMod:widget>.withTag({energy:100}), [[<minecraft:stone>]]);',
        ]) + '\n',
        encoding='utf-8',
    )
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

    rows = browse(station='all', q='', page=1, page_size=100)['items']
    assert len(rows) == 3
    by_output = {row['output_raw']: row for row in rows}
    plain = by_output['<TestMod:widget>']
    meta = by_output['<TestMod:widget:1>']
    tagged = by_output['<TestMod:widget>.withTag({energy:100})']
    assert plain['display_ru'] == 'Обычный виджет'
    assert plain['display_en'] == 'Plain widget'
    assert plain['icon_url'] == '/api/icons/itempanel%7C%D0%9E%D0%B1%D1%8B%D1%87%D0%BD%D1%8B%D0%B9%20%D0%B2%D0%B8%D0%B4%D0%B6%D0%B5%D1%82.png'
    assert meta['display_ru'] == 'Мета виджет'
    assert tagged['display_ru'] == 'Заряженный виджет'
    # A tagged output must not fall back to the plain key/meta entry when its
    # exact NBT catalog row is absent or mismatched.
    assert tagged['display_ru'] != plain['display_ru']
