import asyncio
import json
import time
from pathlib import Path
from zipfile import ZipFile
import struct
import zlib

import pytest
from fastapi import HTTPException
from app.api.routes import create_app
from app.api.schemas import CustomItemRequest, ItemCaseAliasManualRequest, NeiFavoritesRequest, RecipeDraftTemplateRequest, RecipeTaskBoardRequest, RecipeTaskOrderItemRequest, RecipeTaskOrderRequest, RecipeTaskPatchRequest, RecipeTaskRequest


def _write_rgba_png(path: Path, pixels: list[tuple[int, int, int, int]], width: int = 2) -> None:
    height = len(pixels) // width
    raw_rows = []
    for row in range(height):
        raw = bytearray()
        for r, g, b, a in pixels[row * width:(row + 1) * width]:
            raw.extend([r, g, b, a])
        raw_rows.append(b'\x00' + bytes(raw))
    payload = zlib.compress(b''.join(raw_rows))

    def chunk(name: bytes, data: bytes) -> bytes:
        body = name + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xFFFFFFFF)

    path.write_bytes(
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
        + chunk(b'IDAT', payload)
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


def test_health_endpoint_is_available(tmp_path: Path):
    app = create_app(str(tmp_path))
    health_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/health')

    assert health_route() == {'ok': True}


def test_itempanel_atlas_routes_are_available(tmp_path: Path):
    icons_dir = tmp_path / 'itempanel_icons'
    icons_dir.mkdir()
    (tmp_path / 'itempanel.csv').write_text('Item Name,Item ID,Item meta,Has NBT,Display Name\nminecraft:stone,1,0,false,Stone\n', encoding='utf-8')
    _write_rgba_png(icons_dir / 'Stone.png', [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    manifest_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/itempanel/atlas')
    png_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/itempanel/atlas.png')

    manifest = manifest_route()
    png_response = png_route()

    assert '<minecraft:stone>' in manifest['entries']
    assert png_response.media_type == 'image/png'
    assert png_response.body.startswith(b'\x89PNG\r\n\x1a\n')


def test_itempanel_catalog_and_json_merge_routes_are_available(tmp_path: Path):
    (tmp_path / 'itempanel.csv').write_text(
        'Item Name,Item ID,Item meta,Has NBT,Display Name\n'
        'mod:charged,475,0,false,Charged Cell\n',
        encoding='utf-8',
    )
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/itempanel/json')
    merge_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/itempanel/merge')
    merged_csv_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/itempanel/merged')
    catalog_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/itempanel/catalog')

    class BodyRequest:
        headers = {}

        async def body(self):
            return b'{id:475s,Count:1b,tag:{energy:25},Damage:0s}\n'

    uploaded = asyncio.run(upload_route(BodyRequest(), filename='itempanel.json'))
    merged = merge_route()
    merged_csv = merged_csv_route()
    catalog = catalog_route()
    raws = {entry['raw'] for entry in catalog['entries']}

    assert uploaded['ok'] is True
    assert uploaded['summary']['uploaded_snbt_rows'] == 1
    assert merged['summary']['merged_nbt_rows'] == 1
    assert '.cubixrecipes_admin' in merged['path']
    assert Path(merged['path']).name == 'itempanel_merged.csv'
    assert Path(merged['path']).is_file()
    assert merged_csv.media_type.startswith('text/csv')
    assert '<mod:charged>.withTag({energy:25})' in raws


def test_custom_items_are_saved_in_dedicated_admin_folder_with_comment(tmp_path: Path):
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    list_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/custom' and 'GET' in getattr(route, 'methods', set()))
    save_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/custom' and 'POST' in getattr(route, 'methods', set()))

    class UserRequest:
        class state:
            auth_user = {'email': 'player@example.com', 'role': 'default'}

    payload = CustomItemRequest(
        scope='user',
        source_raw='<minecraft:planks>',
        item_raw='<minecraft:planks>.withTag({charge: 1})',
        display_name='Charged planks',
        nbt_raw='{charge: 1}',
        comment='Temporary item for local recipe checks',
    )

    saved = save_route(UserRequest(), payload)
    listed = list_route(UserRequest())
    store_path = tmp_path / '.cubixrecipes_admin' / 'custom_items' / 'items.json'

    assert saved['item']['comment'] == 'Temporary item for local recipe checks'
    assert saved['item']['storage'] == 'backend'
    assert listed['items'][0]['item_raw'] == '<minecraft:planks>.withTag({charge: 1})'
    assert store_path.is_file()
    assert 'Temporary item for local recipe checks' in store_path.read_text(encoding='utf-8')


def test_admin_item_case_alias_report_matches_scripts_to_itempanel(tmp_path: Path):
    scripts_dir = tmp_path / 'scripts_ht'
    scripts_dir.mkdir()
    (scripts_dir / 'Mixed.zs').write_text(
        'recipes.addShaped(<DraconicEvolution:customSpawner>, [[<appliedenergistics2:item.ItemMultiMaterial:41>]]);\n'
        'recipes.addShaped(<EnderIO:itemBrokenSpawner>.withTag({mobType: "Skeleton"}), [[<minecraft:stone>]]);',
        encoding='utf-8',
    )
    (tmp_path / 'itempanel.csv').write_text(
        'Item Name,Item ID,Item meta,Has NBT,Display Name\n'
        'draconicevolution:customspawner,1,0,false,Spawner\n'
        'minecraft:stone,1,0,false,Stone\n',
        encoding='utf-8',
    )
    app = create_app(str(scripts_dir), config_path=str(tmp_path / 'cubixrecipes.config.json'))
    generate_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/item-case-aliases/generate')
    read_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/item-case-aliases')
    public_read_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/item-case-aliases')
    fml_log_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/item-case-aliases/fml-log')
    manual_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/item-case-aliases/manual')

    class LogRequest:
        headers = {}

        async def body(self):
            return b'[10:03:44] [Netty Client IO #5/DEBUG] [FML/cubix_custom_ai]: Fixed block id mismatch magicalcrops:GhastCrop: 2209 (init) -> 2206 (map).\n'

    generated = generate_route()['report']
    loaded = read_route()['report']
    public_loaded = public_read_route()['report']
    fml_loaded = asyncio.run(fml_log_route(LogRequest(), filename='fml-client-latest.log'))['report']
    manual = manual_route(ItemCaseAliasManualRequest(lower_key='minecraft:cwantgenerator', original='Minecraft:CwantGenerator'))['report']

    assert generated['sourceLabel'] == 'Облако'
    assert generated['summary']['uniqueItemKeys'] == 4
    assert generated['summary']['matchedItemKeys'] == 2
    assert generated['summary']['missingItemKeys'] == 2
    assert generated['itemAliases']['draconicevolution:customspawner'] == 'DraconicEvolution:customSpawner'
    assert generated['entityAliases']['skeleton'] == 'Skeleton'
    assert loaded['summary']['uniqueItemKeys'] == generated['summary']['uniqueItemKeys']
    assert public_loaded['itemAliases']['draconicevolution:customspawner'] == 'DraconicEvolution:customSpawner'
    assert fml_loaded['logItemAliases']['magicalcrops:ghastcrop'] == 'magicalcrops:GhastCrop'
    assert fml_loaded['itemAliases']['magicalcrops:ghastcrop'] == 'magicalcrops:GhastCrop'
    assert manual['manualItemAliases']['minecraft:cwantgenerator'] == 'Minecraft:CwantGenerator'
    assert manual['itemAliases']['minecraft:cwantgenerator'] == 'Minecraft:CwantGenerator'
    assert manual['itemAliases']['magicalcrops:ghastcrop'] == 'magicalcrops:GhastCrop'


def test_admin_mod_icon_archive_generates_atlas(tmp_path: Path):
    icon_path = tmp_path / 'icon.png'
    _write_rgba_png(icon_path, [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
    archive_path = tmp_path / 'examplemod_x32.zip'
    with ZipFile(archive_path, 'w') as archive:
        archive.write(icon_path, 'examplemod_x32/First icon.png')
        archive.write(icon_path, 'examplemod_x32/Second icon.png')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive')
    generate_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/generate')
    generation_status_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/generate/status')
    atlas_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/atlases/{filename}')
    public_manifest_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/mod-icons/atlas')
    public_atlas_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/mod-icons/atlases/{filename}')

    class BodyRequest:
        headers = {}

        async def body(self):
            return archive_path.read_bytes()

    uploaded = asyncio.run(upload_route(BodyRequest(), filename='examplemod_x32.zip', replace=False))
    generated = generate_route()
    for _ in range(100):
        generation_status = generation_status_route()
        if generation_status['status'] == 'ready':
            break
        time.sleep(0.01)
    public_manifest_response = public_manifest_route()
    public_manifest = json.loads(public_manifest_response.body)
    manifest = public_manifest['manifest']
    first_atlas = manifest['atlases'][0]
    atlas_response = atlas_route(first_atlas['file'])
    public_atlas_response = public_atlas_route(first_atlas['file'])

    assert uploaded['archive']['name'] == 'examplemod_x32.zip'
    assert generated['job']['status'] in {'queued', 'building', 'ready'}
    assert manifest['totalMods'] == 1
    assert manifest['totalIcons'] == 2
    assert manifest['revision']
    assert manifest['atlases'][0]['file'] == 'mod-icons-x32-1.png'
    assert manifest['atlases'][0]['image_url'].startswith('/api/mod-icons/atlases/')
    assert '?v=' in manifest['atlases'][0]['image_url']
    assert manifest['entries']['x32']['examplemod/First icon']['w'] == 32
    assert manifest['entries']['x32']['examplemod/Second icon']['iconName'] == 'Second icon'
    assert public_manifest['manifest']['entries']['x32']['examplemod/First icon']['modid'] == 'examplemod'
    assert atlas_response.media_type == 'image/png'
    assert atlas_response.body.startswith(b'\x89PNG')
    assert public_atlas_response.media_type == 'image/png'
    assert public_atlas_response.body.startswith(b'\x89PNG')
    assert public_manifest_response.headers['cache-control'] == 'no-cache'
    assert public_atlas_response.headers['cache-control'].startswith('public, max-age=31536000')


def test_admin_mod_icon_atlas_packs_multiple_mods_into_one_page(tmp_path: Path):
    icon_path = tmp_path / 'icon.png'
    _write_rgba_png(icon_path, [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
    first_archive = tmp_path / 'firstmod_x32.zip'
    second_archive = tmp_path / 'secondmod_x32.zip'
    with ZipFile(first_archive, 'w') as archive:
        archive.write(icon_path, 'firstmod_x32/First icon.png')
    with ZipFile(second_archive, 'w') as archive:
        archive.write(icon_path, 'secondmod_x32/Second icon.png')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive')
    generate_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/generate')
    generation_status_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/generate/status')

    class BodyRequest:
        headers = {}

        def __init__(self, path: Path) -> None:
            self.path = path

        async def body(self):
            return self.path.read_bytes()

    asyncio.run(upload_route(BodyRequest(first_archive), filename='firstmod_x32.zip', replace=False))
    asyncio.run(upload_route(BodyRequest(second_archive), filename='secondmod_x32.zip', replace=False))
    generate_route()
    for _ in range(100):
        generated = generation_status_route()
        if generated['status'] == 'ready':
            break
        time.sleep(0.01)
    manifest_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/mod-icons/atlas')
    generated = json.loads(manifest_route().body)['manifest']

    assert generated['totalMods'] == 2
    assert len(generated['atlases']) == 1
    assert generated['atlases'][0]['file'] == 'mod-icons-x32-1.png'
    assert generated['entries']['x32']['firstmod/First icon']['atlasFile'] == 'mod-icons-x32-1.png'
    assert generated['entries']['x32']['secondmod/Second icon']['atlasFile'] == 'mod-icons-x32-1.png'


def test_admin_mod_icon_archive_rejects_unsupported_names(tmp_path: Path):
    icon_path = tmp_path / 'icon.png'
    _write_rgba_png(icon_path, [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
    archive_path = tmp_path / 'examplemod_x32.zip'
    with ZipFile(archive_path, 'w') as archive:
        archive.write(icon_path, 'otherfolder/icon.png')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive')

    class BodyRequest:
        headers = {}

        async def body(self):
            return archive_path.read_bytes()

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(upload_route(BodyRequest(), filename='examplemod_x32.zip', replace=False))

    assert exc_info.value.status_code == 400
    assert 'does not contain PNG icon files' in exc_info.value.detail


def test_admin_mod_icon_archive_download_clean_and_delete(tmp_path: Path):
    icon_path = tmp_path / 'icon.png'
    _write_rgba_png(icon_path, [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])
    archive_path = tmp_path / 'examplemod_x32.zip'
    with ZipFile(archive_path, 'w') as archive:
        archive.write(icon_path, 'examplemod_x32/Own icon.png')
        archive.write(icon_path, 'othermod_x32/Other icon.png')
        archive.writestr('readme.txt', 'extra')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive' and 'POST' in getattr(route, 'methods', set()))
    download_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive' and 'GET' in getattr(route, 'methods', set()))
    delete_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive' and 'DELETE' in getattr(route, 'methods', set()))
    clean_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/mod-icons/archive/clean')

    class BodyRequest:
        headers = {}

        async def body(self):
            return archive_path.read_bytes()

    uploaded = asyncio.run(upload_route(BodyRequest(), filename='examplemod_x32.zip', replace=False))
    downloaded = download_route(filename='examplemod_x32.zip')
    cleaned = clean_route(filename='examplemod_x32.zip')
    deleted = delete_route(filename='examplemod_x32.zip')

    assert uploaded['archive']['name'] == 'examplemod_x32.zip'
    assert downloaded.media_type == 'application/zip'
    assert downloaded.body.startswith(b'PK')
    assert cleaned['cleanup']['removed'] == 2
    assert cleaned['cleanup']['kept'] == 1
    assert deleted['archive']['deleted'] is True
    assert deleted['status']['archives'] == []


def test_save_as_accepts_generated_recipe(tmp_path: Path):
    app = create_app(str(tmp_path))
    save_as = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/save-as')

    response = save_as(
        type(
            'Request',
            (),
            {
                'recipe_uid': 'new-recipe',
                'recipe_type': 'ct_shaped',
                'output_raw': '<minecraft:torch>',
                'matrix': [['<minecraft:coal>', None], [None, '<minecraft:stick>']],
                'name': 'Torch Recipe',
                'target_path': 'saved.zs',
                'binding_mode': 'soft',
            },
        )()
    )

    assert response['ok'] is True
    assert response['recipe']['name'] == 'Torch Recipe'
    assert response['recipe']['output']['raw'] == '<minecraft:torch>'
    assert response['recipe']['matrix'][0][0]['raw'] == '<minecraft:coal>'
    assert (tmp_path / 'saved.zs').read_text(encoding='utf-8').strip().startswith('recipes.addShaped("Torch Recipe"')


def test_save_as_accepts_shapeless_recipe(tmp_path: Path):
    app = create_app(str(tmp_path))
    save_as = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/save-as')

    response = save_as(
        type(
            'Request',
            (),
            {
                'recipe_uid': 'new-recipe',
                'recipe_type': 'ct_shapeless',
                'output_raw': '<minecraft:torch>',
                'matrix': [['<minecraft:coal>', '<minecraft:stick>'], [None, None]],
                'name': None,
                'target_path': 'shapeless.zs',
                'binding_mode': 'soft',
            },
        )()
    )

    saved_text = (tmp_path / 'shapeless.zs').read_text(encoding='utf-8').strip()
    assert response['ok'] is True
    assert response['recipe']['recipe_type'] == 'ct_shapeless'
    assert saved_text == 'recipes.addShapeless(<minecraft:torch>, [<minecraft:coal>, <minecraft:stick>]);'


def test_save_as_renders_remove_template_and_multiline_shaped_matrix(tmp_path: Path):
    app = create_app(str(tmp_path))
    save_as = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/save-as')

    response = save_as(
        type(
            'Request',
            (),
            {
                'recipe_uid': 'new-recipe',
                'recipe_type': 'avaritia_extreme_shaped',
                'output_raw': '<minecraft:glass>',
                'matrix': [['<minecraft:stone>']],
                'name': None,
                'target_path': 'extreme.zs',
                'binding_mode': 'soft',
                'remove_template': 'recipes.remove({output_wildcard});',
            },
        )()
    )

    saved_text = (tmp_path / 'extreme.zs').read_text(encoding='utf-8')
    assert response['ok'] is True
    assert saved_text.startswith('recipes.remove(<minecraft:glass:*>);\nmods.avaritia.ExtremeCrafting.addShaped(<minecraft:glass>, [\n')
    assert saved_text.rstrip().endswith(']);')


def test_admin_zs_cloud_can_rename_delete_and_keep_root_backup(tmp_path: Path):
    recipe_path = tmp_path / 'cloud.zs'
    recipe_path.write_text('recipes.addShaped(<minecraft:apple>, [[<minecraft:stick>]]);\n', encoding='utf-8')
    app = create_app(str(tmp_path), config_path=str(tmp_path / 'cubixrecipes.config.json'))
    list_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files' and 'GET' in getattr(route, 'methods', set()))
    download_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files/download')
    rename_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files/rename')
    delete_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files' and 'DELETE' in getattr(route, 'methods', set()))
    backup_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/backups')

    files = list_route()['files']
    assert [item['name'] for item in files] == ['cloud.zs']
    assert not any('.cubixrecipes_admin' in item['path'] for item in files)

    downloaded = download_route(path=str(recipe_path))
    renamed = rename_route(type('RenameRequest', (), {'path': str(recipe_path), 'new_name': 'renamed.zs'})())
    renamed_path = tmp_path / 'renamed.zs'
    deleted = delete_route(type('DeleteRequest', (), {'path': str(renamed_path)})())

    class RootRequest:
        state = type('State', (), {'auth_user': {'is_root_admin': True}})()

    backups = backup_route(RootRequest())['backups']

    assert downloaded.body.startswith(b'recipes.addShaped')
    assert renamed['files'][0]['name'] == 'renamed.zs'
    assert deleted['files'] == []
    assert not renamed_path.exists()
    assert any(item['name'] == 'cloud.zs' for item in backups)
    assert any(item['name'] == 'renamed.zs' for item in backups)
    assert list_route()['files'] == []


def test_admin_zs_cloud_uploads_raw_files_and_handles_conflicts(tmp_path: Path):
    app = create_app(str(tmp_path), config_path=str(tmp_path / 'cubixrecipes.config.json'))
    upload_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files/upload')
    list_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/files' and 'GET' in getattr(route, 'methods', set()))
    backup_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/zs-cloud/backups')

    def request(filename: str, text: str, mode: str = 'fail'):
        return type('UploadRequest', (), {'filename': filename, 'text': text, 'mode': mode})()

    first_text = 'recipes.addShaped(<minecraft:apple>, []);\n'
    overwrite_text = 'recipes.addShaped(<minecraft:torch>, []);\n'
    append_text = 'recipes.addShapeless(<minecraft:stick>, [<minecraft:planks>]);\n'

    uploaded = upload_route(request('bundle.zs', first_text))
    target = tmp_path / 'bundle.zs'

    with pytest.raises(HTTPException) as conflict:
        upload_route(request('bundle.zs', overwrite_text))

    overwritten = upload_route(request('bundle.zs', overwrite_text, 'overwrite'))
    appended = upload_route(request('bundle.zs', append_text, 'append'))

    class RootRequest:
        state = type('State', (), {'auth_user': {'is_root_admin': True}})()

    backups = backup_route(RootRequest())['backups']

    assert uploaded['path'] == str(target)
    assert conflict.value.status_code == 409
    assert overwritten['files'][0]['name'] == 'bundle.zs'
    assert appended['files'][0]['name'] == 'bundle.zs'
    assert target.read_text(encoding='utf-8') == overwrite_text.rstrip() + '\n' + append_text
    assert [item['name'] for item in list_route()['files']] == ['bundle.zs']
    assert any(item['name'] == 'bundle.zs' for item in backups)


def test_recipe_draft_templates_are_shared_for_admins_only(tmp_path: Path):
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    list_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipe-drafts/templates' and 'GET' in getattr(route, 'methods', set()))
    create_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipe-drafts/templates' and 'POST' in getattr(route, 'methods', set()))
    delete_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipe-drafts/templates/{draft_id}' and 'DELETE' in getattr(route, 'methods', set()))

    def auth_request(email: str, role: str):
        return type('Request', (), {'state': type('State', (), {'auth_user': {'email': email, 'role': role, 'is_root_admin': False}})()})()

    def payload(output_raw: str):
        return RecipeDraftTemplateRequest(
            outputRaw=output_raw,
            sourceText=f'recipes.addShaped({output_raw}, []);',
            name=f'Template {output_raw}',
            recipe={
                'recipe_uid': 'draft',
                'recipe_type': 'ct_shaped',
                'output': {'raw': output_raw},
                'matrix': [],
                'grid_w': 0,
                'grid_h': 0,
                'source': {'kind': 'local_draft'},
            },
        )

    first = create_route(auth_request('moderator-a@example.com', 'moderator'), payload('<minecraft:planks>'))['template']
    second = create_route(auth_request('moderator-b@example.com', 'moderator'), payload('<minecraft:stick>'))['template']

    moderator_a_templates = list_route(auth_request('moderator-a@example.com', 'moderator'))['templates']
    admin_templates = list_route(auth_request('admin@example.com', 'admin'))['templates']

    assert [item['id'] for item in moderator_a_templates] == [first['id']]
    assert {item['id'] for item in admin_templates} == {first['id'], second['id']}

    with pytest.raises(HTTPException) as forbidden:
        delete_route(second['id'], auth_request('moderator-a@example.com', 'moderator'))

    assert forbidden.value.status_code == 403

    assert delete_route(second['id'], auth_request('admin@example.com', 'admin')) == {'ok': True}
    assert [item['id'] for item in list_route(auth_request('admin@example.com', 'admin'))['templates']] == [first['id']]


def test_admin_recipe_tasks_track_status_order_and_review_audit(tmp_path: Path):
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    list_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks' and 'GET' in getattr(route, 'methods', set()))
    create_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks' and 'POST' in getattr(route, 'methods', set()))
    update_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks/{task_id}' and 'PATCH' in getattr(route, 'methods', set()))
    reorder_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks/order')
    board_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks/board')
    delete_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/admin/tasks/{task_id}' and 'DELETE' in getattr(route, 'methods', set()))

    def auth_request(email: str):
        return type('Request', (), {'state': type('State', (), {'auth_user': {'email': email, 'role': 'admin', 'is_root_admin': False}})()})()

    created = create_route(auth_request('lead@example.com'), RecipeTaskRequest(
        itemRaw='<minecraft:planks>',
        itemTitle='Доски',
        title='Сделать рецепт досок',
        priority='high',
        estimatedDays=3,
        deadlineDate='2026-06-30',
        assigneeEmail='',
        helperEmails=['helper@example.com'],
    ))['task']

    assert created['createdByEmail'] == 'lead@example.com'
    assert created['status'] == 'planned'
    assert created['priority'] == 'high'
    assert created['helperEmails'] == ['helper@example.com']

    in_progress = update_route(created['id'], auth_request('worker@example.com'), RecipeTaskPatchRequest(status='in_progress'))['task']
    assert in_progress['status'] == 'in_progress'
    assert in_progress['assigneeEmail'] == 'worker@example.com'

    reordered = reorder_route(auth_request('worker@example.com'), RecipeTaskOrderRequest(tasks=[
        RecipeTaskOrderItemRequest(id=created['id'], status='review', sortOrder=1000),
    ]))['tasks']
    review_task = next(item for item in reordered if item['id'] == created['id'])
    assert review_task['status'] == 'review'
    assert review_task['submittedByEmail'] == 'worker@example.com'
    assert review_task['submittedAt'] > 0

    done = update_route(created['id'], auth_request('admin@example.com'), RecipeTaskPatchRequest(status='done'))['task']
    assert done['reviewedByEmail'] == 'admin@example.com'
    assert done['approvedAt'] > 0

    board = board_route(RecipeTaskBoardRequest(boardMode='deadline'))
    assert board['boardMode'] == 'deadline'
    assert list_route()['tasks'][0]['id'] == created['id']

    assert delete_route(created['id']) == {'ok': True}
    assert list_route()['tasks'] == []


def test_nei_favorites_are_saved_per_moderator_under_data(tmp_path: Path):
    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))
    get_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/nei/favorites' and 'GET' in getattr(route, 'methods', set()))
    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/nei/favorites' and 'PUT' in getattr(route, 'methods', set()))

    def auth_request(email: str):
        return type('Request', (), {'state': type('State', (), {'auth_user': {'email': email, 'role': 'moderator', 'is_root_admin': False}})()})()

    initial = get_route(auth_request('moderator@example.com'))
    assert initial['tabs'][0]['name'] == 'Основное'

    saved = put_route(auth_request('moderator@example.com'), NeiFavoritesRequest(
        activeTabId='main',
        favoriteHotkey='Ctrl+A',
        hiddenPatterns=['<botany:pigment:*>'],
        tabs=[{
            'id': 'main',
            'name': 'Botany',
            'items': [{'raw': '<botany:pigment:4>.withTag({color: 1})', 'addedAt': 1770000000000}],
        }],
    ))

    assert saved['ok'] is True
    assert saved['activeTabId'] == 'main'
    assert saved['tabs'][0]['items'][0]['raw'] == '<botany:pigment:4>.withTag({color: 1})'
    stored = json.loads((tmp_path / 'data' / 'nei_favorites.json').read_text(encoding='utf-8'))
    assert stored['users']['moderator@example.com']['hiddenPatterns'] == ['<botany:pigment:*>']
    assert get_route(auth_request('other@example.com'))['tabs'][0]['items'] == []


def test_save_as_trims_empty_recipe_border_for_simple_recipes(tmp_path: Path):
    app = create_app(str(tmp_path))
    save_as = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/save-as')

    response = save_as(
        type(
            'Request',
            (),
            {
                'recipe_uid': 'new-recipe',
                'recipe_type': 'ct_shaped',
                'output_raw': '<minecraft:chest>',
                'matrix': [
                    [None, None, None, None],
                    [None, '<minecraft:planks>', '<minecraft:planks>', None],
                    [None, '<minecraft:planks>', '<minecraft:planks>', None],
                    [None, None, None, None],
                ],
                'name': None,
                'target_path': 'trimmed.zs',
                'binding_mode': 'soft',
            },
        )()
    )

    assert response['ok'] is True
    assert response['recipe']['grid_w'] == 2
    assert response['recipe']['grid_h'] == 2
    saved_text = (tmp_path / 'trimmed.zs').read_text(encoding='utf-8').strip()
    assert '[[<minecraft:planks>, <minecraft:planks>], [<minecraft:planks>, <minecraft:planks>]]' in saved_text


def test_save_as_rejects_target_path_outside_allowed_roots(tmp_path: Path):
    app = create_app(str(tmp_path))
    save_as = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/save-as')
    with pytest.raises(HTTPException) as exc:
        save_as(
            type(
                'Request',
                (),
                {
                    'recipe_uid': 'new-recipe',
                    'recipe_type': 'ct_shaped',
                    'output_raw': '<minecraft:chest>',
                    'matrix': [[None, '<minecraft:planks>']],
                    'name': None,
                    'target_path': '../outside-save.zs',
                    'binding_mode': 'soft',
                },
            )()
        )
    assert exc.value.status_code == 400

def test_update_existing_recipe_persists_changes(tmp_path: Path):
    recipe_file = tmp_path / 'recipes.zs'
    recipe_file.write_text('recipes.addShaped(<minecraft:torch>, [[<minecraft:coal>]]);\n', encoding='utf-8')
    app = create_app(str(tmp_path))
    search_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/search')
    update_route = next(
        route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/{recipe_uid}' and 'PUT' in getattr(route, 'methods', set())
    )

    recipe_uid = search_route(type('SearchRequest', (), {'output_item_raw': '<minecraft:torch>'})())['matches'][0]['recipe_uid']
    response = update_route(
        recipe_uid,
        type(
            'UpdateRequest',
            (),
            {
                'recipe_type': 'ct_shaped',
                'output_raw': '<minecraft:torch>',
                'matrix': [['<minecraft:redstone>']],
                'name': None,
                'binding_mode': 'soft',
            },
        )(),
    )

    assert response['updatedRecipe']['output']['raw'] == '<minecraft:torch>'
    assert response['updatedRecipe']['matrix'][0][0]['raw'] == '<minecraft:redstone>'
    assert '<minecraft:redstone>' in recipe_file.read_text(encoding='utf-8')


def test_recipe_uses_route_finds_ingredient_matches(tmp_path: Path):
    recipe_file = tmp_path / 'recipes.zs'
    recipe_file.write_text('recipes.addShaped(<minecraft:torch>, [[<minecraft:coal>], [<minecraft:stick>]]);\n', encoding='utf-8')
    app = create_app(str(tmp_path))
    uses_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/uses')

    response = uses_route(type('UsesRequest', (), {'item_raw': '<minecraft:stick:0>'})())

    assert response['matches'][0]['output']['raw'] == '<minecraft:torch>'
    assert response['matches'][0]['matrix'][1][0]['raw'] == '<minecraft:stick>'


def test_update_recipe_returns_404_when_recipe_uid_is_missing(tmp_path: Path):
    app = create_app(str(tmp_path))
    update_route = next(
        route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/{recipe_uid}' and 'PUT' in getattr(route, 'methods', set())
    )

    with pytest.raises(HTTPException) as exc:
        update_route(
            'missing-id',
            type(
                'UpdateRequest',
                (),
                {
                    'recipe_type': 'ct_shaped',
                    'output_raw': '<minecraft:torch>',
                    'matrix': [['<minecraft:redstone>']],
                    'name': None,
                    'binding_mode': 'soft',
                },
            )(),
        )
    assert exc.value.status_code == 404


def test_project_settings_are_persisted_and_reload_storage(tmp_path: Path):
    scripts_dir = tmp_path / 'custom_scripts'
    scripts_dir.mkdir()
    (scripts_dir / 'recipe.zs').write_text('recipes.addShaped(<minecraft:apple>, [[<minecraft:stick>]]);\n', encoding='utf-8')
    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))

    get_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'GET' in getattr(route, 'methods', set()))
    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    search_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/recipes/search')

    initial = get_route()
    assert initial['scripts_dir'] == 'scripts'

    updated = put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': str(scripts_dir),
                    'mods_dir': '',
                    'assets_dir': '',
                    'recipe_db_path': str(tmp_path / 'recipes.json'),
                    'extra_icon_sources': [],
                    'extra_recipe_sources': [],
                }
            },
        )()
    )

    assert updated['scripts_dir'] == str(scripts_dir)
    assert updated['validation']['scripts_dir']['exists'] is True
    matches = search_route(type('SearchRequest', (), {'output_item_raw': '<minecraft:apple>'})())['matches']
    assert len(matches) == 1
    assert config_path.exists()


def test_debug_summary_exposes_recipe_and_asset_diagnostics(tmp_path: Path):
    scripts_dir = tmp_path / 'scripts'
    scripts_dir.mkdir()
    (scripts_dir / 'recipe.zs').write_text('recipes.addShaped(<minecraft:apple>, [[<minecraft:stick>]]);\n', encoding='utf-8')
    assets_dir = tmp_path / 'assets'
    (assets_dir / 'assets' / 'minecraft' / 'textures' / 'items').mkdir(parents=True)
    (assets_dir / 'assets' / 'minecraft' / 'textures' / 'items' / 'apple.png').write_bytes(b'png')
    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))

    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    debug_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/debug/summary')

    put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': str(scripts_dir),
                    'mods_dir': '',
                    'assets_dir': str(assets_dir),
                    'recipe_db_path': '',
                    'extra_icon_sources': [],
                    'extra_recipe_sources': [],
                }
            },
        )()
    )

    payload = debug_route()

    assert payload['summary']['recipes_scanned'] == 1
    assert payload['summary']['icons_found'] == 1
    assert payload['config']['assets_dir'] == str(assets_dir)
    assert payload['recipe_scan']['files'][0]['recipe_count'] == 1
    assert payload['asset_scan']['counters']['textures_items'] == 1


def test_debug_log_ingest_and_export(tmp_path: Path):
    app = create_app(str(tmp_path))
    post_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/debug/log' and 'POST' in getattr(route, 'methods', set()))
    get_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/debug/log' and 'GET' in getattr(route, 'methods', set()))

    request = type('LogRequest', (), {'model_dump': lambda self=None: {'source': 'FRONTEND', 'level': 'WARN', 'category': 'UI', 'message': 'Test event', 'details': {'clicked': True, 'raw_input': 'x' * 600}, 'verbose_only': False}})()
    post_route(request)
    post_route(request)
    payload = get_route(include_text=True, include_details=False)
    incremental = get_route(since_id=0, limit=10, include_details=True, include_text=True)

    assert payload['events'][-1]['message'] == 'Test event'
    assert payload['events'][-1]['repeat_count'] == 2
    assert payload['diagnostics']['bottleneck'] in {'snapshot', 'filter', 'serialize'}
    assert 'Test event' in incremental['exportText']
    assert incremental['events'][-1]['details']['raw_input'].endswith('…')


def test_asset_scan_reads_nested_jars_from_mods_dir_and_resolver_reports_sources(tmp_path: Path):
    mods_dir = tmp_path / 'mods'
    mods_dir.mkdir()
    archive_path = mods_dir / 'examplemod.jar'
    with ZipFile(archive_path, 'w') as archive:
        archive.writestr('assets/examplemod/textures/items/seed.png', b'png')

    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))

    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    resolve_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/resolve')
    debug_assets_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/debug/assets')
    debug_resolver_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/debug/resolver')

    put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': 'scripts',
                    'mods_dir': str(mods_dir),
                    'assets_dir': '',
                    'recipe_db_path': '',
                    'extra_icon_sources': [],
                    'extra_recipe_sources': [],
                    'verbose_debug_logging': True,
                }
            },
        )()
    )

    resolved = resolve_route(type('ResolveRequest', (), {'item_raw': '<examplemod:seed>', 'settings': {}})())
    assets_payload = debug_assets_route()
    resolver_payload = debug_resolver_route()

    assert assets_payload['counters']['textures_items'] == 1
    assert any(source['nested_archives'] for source in assets_payload['sources'])
    assert resolved['icon_asset_id'] is not None
    assert any(entry['item_raw'] == '<examplemod:seed>' and entry['checked_sources'] for entry in resolver_payload['entries'])


def test_index_status_returns_404_for_unknown_scan_id(tmp_path: Path):
    app = create_app(str(tmp_path))
    status_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/index/status/{scan_id}')
    with pytest.raises(HTTPException) as exc:
        status_route('scan-missing')
    assert exc.value.status_code == 404


def test_icon_proxy_streams_binary_from_indexed_archive(tmp_path: Path):
    mods_dir = tmp_path / 'mods'
    mods_dir.mkdir()
    archive_path = mods_dir / 'examplemod.jar'
    with ZipFile(archive_path, 'w') as archive:
        archive.writestr('assets/examplemod/textures/items/seed.png', b'png-binary')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    resolve_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/resolve')
    icon_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/icons/{icon_asset_id:path}')

    put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': 'scripts',
                    'mods_dir': str(mods_dir),
                    'assets_dir': '',
                    'recipe_db_path': '',
                    'extra_icon_sources': [],
                    'extra_recipe_sources': [],
                }
            },
        )()
    )
    resolved = resolve_route(type('ResolveRequest', (), {'item_raw': '<examplemod:seed>', 'settings': {}})())
    encoded_asset_id = resolved['icon_url'].split('/api/icons/', 1)[1]
    response = icon_route(encoded_asset_id)

    assert response.media_type == 'image/png'
    assert response.body == b'png-binary'
    assert '%' in resolved['icon_url']


def test_itempanel_icon_catalog_resolves_before_asset_scan(tmp_path: Path):
    icons_dir = tmp_path / 'itempanel_icons'
    icons_dir.mkdir()
    (tmp_path / 'itempanel.csv').write_text('Item Name,Item ID,Item meta,Has NBT,Display Name\nminecraft:stone,1,0,false,Камень\n', encoding='cp1251')
    _write_rgba_png(icons_dir / 'Камень.png', [(255, 0, 0, 255), (0, 255, 0, 255), (0, 0, 255, 255), (255, 255, 0, 255)])

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    resolve_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/resolve')
    icon_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/icons/{icon_asset_id:path}')

    resolved = resolve_route(type('ResolveRequest', (), {'item_raw': '<minecraft:stone>', 'settings': {}})())
    encoded_asset_id = resolved['icon_url'].split('/api/icons/', 1)[1]
    response = icon_route(encoded_asset_id)

    assert resolved['strategy'] == 'itempanel_icon_catalog'
    assert resolved['display_name'] == 'Камень'
    assert response.media_type == 'image/png'
    assert response.body.startswith(b'\x89PNG')


def test_asset_scan_registers_icons_from_mods_json_tree(tmp_path: Path):
    manifest_path = tmp_path / 'examplemod.jar.json'
    manifest_payload = {
        'mod_name': 'examplemod',
        'mod_path': str(tmp_path / 'mods' / 'examplemod.jar'),
        'mod_type': 'jar',
        'tree': {
            'assets': {
                'type': 'directory',
                'children': {
                    'examplemod': {
                        'type': 'directory',
                        'children': {
                            'textures': {
                                'type': 'directory',
                                'children': {
                                    'items': {
                                        'type': 'directory',
                                        'children': {
                                            'seed.png': {'type': 'file', 'extension': '.png', 'size': 10},
                                            'seed.png.mcmeta': {'type': 'file', 'extension': '.mcmeta', 'size': 10},
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            }
        },
    }
    manifest_path.write_text(json.dumps(manifest_payload), encoding='utf-8')

    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    resolve_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/items/resolve')

    put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': 'scripts',
                    'mods_dir': '',
                    'assets_dir': '',
                    'recipe_db_path': '',
                    'extra_icon_sources': [str(tmp_path)],
                    'extra_recipe_sources': [],
                }
            },
        )()
    )
    resolved = resolve_route(type('ResolveRequest', (), {'item_raw': '<examplemod:seed>', 'settings': {}})())

    assert resolved['icon_asset_id'] is not None
    assert resolved['animated'] is True


def test_project_ui_preferences_update_is_lightweight(tmp_path: Path):
    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))
    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project/ui')

    response = put_route(type('UiRequest', (), {'model_dump': lambda self=None: {
        'display_mode': 'icons',
        'animations_enabled': False,
        'density_mode': 'compact',
        'editor_mode': 'edit',
        'language': 'ru',
        'active_view_tab': 'editor',
        'reset_layout_version': 4,
        'workspace_layout': {'columns': 2, 'compact_header': True},
        'panel_layout': [
            {'id': 'hero', 'zone': 'topLeft', 'order': 0, 'visible': True, 'height': 120, 'width_units': 3},
            {'id': 'input', 'zone': 'topLeft', 'order': 1, 'visible': True, 'height': 500, 'width_units': 2},
            {'id': 'output', 'zone': 'topRight', 'order': 2, 'visible': True, 'height': 420, 'width_units': 1},
        ],
    }})())

    assert response['ui_preferences']['workspace_layout']['columns'] == 2
    assert response['ui_preferences']['animations_enabled'] is False
    assert response['ui_preferences']['panel_layout'][1]['height'] == 500
    stored = json.loads(config_path.read_text(encoding='utf-8'))
    assert stored['ui_preferences']['workspace_layout']['compact_header'] is True


def test_parse_route_tolerates_invalid_model_texture_reference(tmp_path: Path):
    assets_dir = tmp_path / 'assets'
    model_dir = assets_dir / 'assets' / 'energyadditions' / 'models' / 'item'
    model_dir.mkdir(parents=True)
    (model_dir / 'easolartype10.json').write_text('{"textures": {"layer0": "#missing"}}', encoding='utf-8')
    config_path = tmp_path / 'cubixrecipes.config.json'
    app = create_app(config_path=str(config_path))

    put_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    parse_route = next(route.endpoint for route in app.routes if getattr(route, 'path', '') == '/api/parse')

    put_route(
        type(
            'SettingsRequest',
            (),
            {
                'model_dump': lambda self=None: {
                    'scripts_dir': 'scripts',
                    'mods_dir': '',
                    'assets_dir': str(assets_dir),
                    'recipe_db_path': '',
                    'extra_icon_sources': [],
                    'extra_recipe_sources': [],
                    'verbose_debug_logging': True,
                }
            },
        )()
    )

    response = parse_route(type('ParseRequest', (), {'text': 'mods.avaritia.ExtremeCrafting.addShaped(<energyadditions:easolartype10>, [[<energyadditions:easolartype10>]]);'})())

    assert response['kind'] == 'recipe'
    assert response['recipe']['output']['raw'] == '<energyadditions:easolartype10>'
    assert response['recipe']['output_resolution']['strategy'] == 'placeholder'


def test_projred_pipe_recipe_parse_save_as_and_reread_keep_output_quantity(tmp_path: Path):
    app = create_app(config_path=str(tmp_path / 'cubixrecipes.config.json'))
    scripts = tmp_path / 'scripts'
    scripts.mkdir()
    settings_route = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/settings/project' and 'PUT' in getattr(route, 'methods', set()))
    settings_route(type('SettingsRequest', (), {'model_dump': lambda self=None: {
        'scripts_dir': str(scripts), 'mods_dir': '', 'assets_dir': '', 'recipe_db_path': '',
        'extra_icon_sources': [], 'extra_recipe_sources': [],
    }})())
    parse_route = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/parse')
    save_as = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/recipes/save-as')
    get_recipe = next(route.endpoint for route in _all_routes(app) if getattr(route, 'path', '') == '/api/recipes/{recipe_uid}')

    parsed = parse_route(type('ParseRequest', (), {
        'text': 'recipes.addShaped(<ProjRed|Illumination:lamp> * 4, [[<ProjRed|Core:wire>]]);'
    })())
    assert parsed['recipe']['output']['raw'] == '<ProjRed|Illumination:lamp>'
    assert parsed['recipe']['output']['quantity'] == 4
    assert parsed['recipe']['matrix'][0][0]['raw'] == '<ProjRed|Core:wire>'

    saved = save_as(type('SaveAsRequest', (), {
        'recipe_uid': 'new-projred',
        'recipe_type': 'ct_shaped',
        'output_raw': '<ProjRed|Illumination:lamp> * 16',
        'matrix': [['<ProjRed|Core:wire>']],
        'name': 'ProjectRed lamp',
        'target_path': 'projred.zs',
        'binding_mode': 'soft',
        'output_amount': 16,
        'preferred': None,
        'cube_parameter': 0,
        'cube_rotatable': False,
        'recipe_group': None,
        'remove_template': None,
    })())
    assert saved['ok'] is True
    assert saved['recipe']['output']['raw'] == '<ProjRed|Illumination:lamp>'
    assert saved['recipe']['output']['quantity'] == 16
    source_path = tmp_path / 'scripts' / 'projred.zs'
    assert '<ProjRed|Illumination:lamp> * 16' in source_path.read_text(encoding='utf-8')

    reread = get_recipe(saved['new_uid'])
    assert reread['output']['raw'] == '<ProjRed|Illumination:lamp>'
    assert reread['output']['quantity'] == 16
    parsed_again = parse_route(type('ParseRequest', (), {'text': source_path.read_text(encoding='utf-8')})())
    assert parsed_again['recipe']['output']['quantity'] == 16
    assert parsed_again['recipe']['output']['raw'] == '<ProjRed|Illumination:lamp>'


def test_cubixcraft_variant_mutations_fail_closed_on_corrupt_state_and_sync_keeps_disabled(tmp_path: Path):
    from app.api.cubixcraft_variants import (
        delete_variant,
        list_variants,
        save_variant,
        set_variant_state,
        sync_published_variants,
        _normalize_source,
        _variant_id,
    )

    admin_data_dir = tmp_path / '.cubixrecipes_admin'
    admin_data_dir.mkdir()
    state_path = admin_data_dir / 'cubixcraft_variants.json'
    state_path.write_text('{not valid json', encoding='utf-8')

    class Request:
        state = type('State', (), {
            'auth_user': {'role': 'admin', 'email': 'admin@example.com'},
            'server_context': type('Context', (), {'admin_data_dir': admin_data_dir})(),
        })()

        def __init__(self, payload=None):
            self.payload = payload or {}

        async def json(self):
            return self.payload

    with pytest.raises(HTTPException) as exc:
        list_variants(Request())
    assert exc.value.status_code == 503
    for operation in (
        lambda: asyncio.run(save_variant(Request({'filePath': 'recipes.zs', 'output': '<m:o>', 'source': 'source'}))),
        lambda: asyncio.run(sync_published_variants(Request({'filePath': 'recipes.zs', 'recipes': []}))),
        lambda: asyncio.run(set_variant_state('missing', Request({'active': False}))),
        lambda: delete_variant('missing', Request()),
    ):
        with pytest.raises(HTTPException) as exc:
            operation()
        assert exc.value.status_code == 503
    assert state_path.read_text(encoding='utf-8') == '{not valid json'

    source = '// CubixRecipes:preferred\nmods.cubixcraft.Astral.addRecipe("common", <minecraft:stick>, [[]]);'
    state_path.write_text(json.dumps([{
        'id': _variant_id('recipes.zs', '<minecraft:stick>', _normalize_source(source)),
        'filePath': 'recipes.zs',
        'output': '<minecraft:stick>',
        'source': source,
        'active': False,
        'preferred': False,
    }]), encoding='utf-8')
    fresh_source = '// CubixRecipes:preferred\nmods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond>, [[]]);'
    response = asyncio.run(sync_published_variants(Request({
        'filePath': 'recipes.zs',
        'recipes': [
            {'output': '<minecraft:stick>', 'source': source},
            {'output': '<minecraft:diamond>', 'source': fresh_source},
        ],
    })))
    assert response['ok'] is True
    imported = {item['output']: item for item in response['variants']}
    assert imported['<minecraft:stick>']['active'] is False
    assert imported['<minecraft:stick>']['preferred'] is False
    assert imported['<minecraft:diamond>']['active'] is True
    assert imported['<minecraft:diamond>']['preferred'] is True
    stored = json.loads(state_path.read_text(encoding='utf-8'))
    assert len(stored) == 2
    by_output = {item['output']: item for item in stored}
    assert by_output['<minecraft:stick>']['active'] is False
    assert by_output['<minecraft:stick>']['preferred'] is False
    assert by_output['<minecraft:diamond>']['preferred'] is True
