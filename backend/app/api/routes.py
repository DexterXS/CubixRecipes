from __future__ import annotations

import json
import hashlib
import hmac
import os
import re
import secrets
from pathlib import Path
from time import perf_counter
from typing import Any, Optional
from urllib.parse import quote, urlencode, urlparse
from urllib.parse import unquote
from zipfile import ZipFile
from contextvars import ContextVar

from fastapi import APIRouter, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool

# Context variables and dynamic proxy pattern for multiple servers
active_request: ContextVar[Optional[Request]] = ContextVar('active_request', default=None)

class ContextProxy:
    def __init__(self, get_context_fn, attr_name):
        object.__setattr__(self, '_get_context_fn', get_context_fn)
        object.__setattr__(self, '_attr_name', attr_name)

    def __getattr__(self, name):
        context = self._get_context_fn()
        target = getattr(context, self._attr_name)
        return getattr(target, name)

    def __setattr__(self, name, value):
        context = self._get_context_fn()
        target = getattr(context, self._attr_name)
        setattr(target, name, value)

class PathProxy:
    def __init__(self, get_path_fn):
        object.__setattr__(self, '_get_path_fn', get_path_fn)

    def __getattr__(self, name):
        return getattr(self._get_path_fn(), name)

    def __str__(self):
        return str(self._get_path_fn())

    def __fspath__(self):
        return os.fspath(self._get_path_fn())


from app.api.first_party_app import (configured_trial_origins, is_trial_state,
    make_first_party_app_router, make_trial_state_payload, trial_state_is_fresh)
from app.api.schemas import AccessControlRequest, AuctionPlannerRequest, BatchSearchRequest, CloudFileRequest, CreateFileRequest, CreateRecipeRequest, CustomItemRequest, DebugLogEventRequest, IndexScanRequest, IngredientSearchRequest, ItemCaseAliasManualRequest, ModReplacementRequest, NeiFavoritesRequest, ParseRequest, ProjectSettingsRequest, RecipeDraftPreferencesRequest, RecipeDraftTemplateRequest, DraftAlternativeChoicesRequest, DraftBatchExportRequest, RecipeTaskBoardRequest, RecipeTaskOrderRequest, RecipeTaskPatchRequest, RecipeTaskRequest, RenameCloudFileRequest, ResolveRequest, RoleUpdateRequest, SaveAsRequest, SearchRequest, UiPreferencesRequest, UpdateRecipeRequest, UploadCloudFileRequest
from app.auth.access_control import AccessControlStore
from app.auth.permissions import permission_for_request, user_has_permission, required_tab
from app.auth.service import AuthService
from app.auth import frontend_session as front_login
from app.auth import browser_session as browser_auth
from app.config.project_config import ProjectConfigService
from app.debug.debug_service import DebugService
from app.debug.log_service import DebugLogService
from app.domain.models import Recipe
from app.indexer.asset_index import AssetIndex
from app.indexer.itempanel_icon_catalog import ItemPanelIconCatalog
from app.items.item_catalog import ItemCatalogService
from app.items.item_catalog import build_item_raw
from app.items.oredict_parser import build_oredict_indexes
from app.items.custom_items import CustomItemService
from app.parsers.recipe_parser import RecipeParser
from app.resolver.item_resolver import ItemResolver
from app.services.item_case_alias_service import ItemCaseAliasService
from app.services.mod_icon_atlas_service import ArchiveAlreadyExistsError, ArchiveNotFoundError, InvalidModIconArchiveError, ModIconAtlasService
from app.services.recipe_service import RecipeService
from app.storage.zs_cloud import ZsCloudBackupService
from app.storage.nei_favorites import NeiFavoritesStore
from app.storage.auction_planner import AuctionPlannerStore
from app.storage.recipe_drafts import RecipeDraftTemplateStore
from app.storage.recipe_tasks import RecipeTaskConflict, RecipeTaskStale, RecipeTaskStorageError, RecipeTaskStore
from app.storage.zs_storage import ZsStorage


GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo'
OAUTH_STATE_COOKIE = 'cubix_oauth_state'


def serialize_recipe(recipe: Recipe) -> dict:
    return {
        'recipe_uid': recipe.recipe_uid,
        'recipe_type': recipe.recipe_type,
        'binding_mode': recipe.binding_mode.value,
        'name': recipe.name,
        'recipe_group': recipe.recipe_group,
        'preferred': recipe.preferred,
        'output_amount': recipe.output.quantity,
        'output': {
            'raw': recipe.output.raw,
            'modid': recipe.output.modid,
            'name': recipe.output.name,
            'metaKind': recipe.output.meta_mode.value,
            'metaValue': recipe.output.meta_value,
            'quantity': recipe.output.quantity,
        },
        'cube_parameter': recipe.cube_parameter,
        'cube_rotatable': recipe.cube_rotatable,
        'output_resolution': recipe.output_resolution,
        'grid_w': recipe.grid_w,
        'grid_h': recipe.grid_h,
        'matrix': [
            [
                {
                    'raw': cell.raw,
                    'parsed': None if cell.item is None else {
                        'modid': cell.item.modid,
                        'name': cell.item.name,
                        'metaKind': cell.item.meta_mode.value,
                        'metaValue': cell.item.meta_value,
                        'quantity': cell.item.quantity,
                    },
                    'resolution': cell.resolution,
                }
                for cell in row
            ]
            for row in recipe.matrix
        ],
        'source': {
            'kind': recipe.source.kind,
            'path': recipe.source.path,
            'start_offset': recipe.source.start_offset,
            'end_offset': recipe.source.end_offset,
        },
        'remove_template': recipe.remove_template,
        'diagnostics': {'parseWarnings': recipe.diagnostics, 'resolverHints': []},
    }


BROWSE_STATIONS = ('all', 'hypercube', 'cubixcraft', 'avaritia', 'crafting', 'inventory')


def _recipe_has_ingredients(recipe: Recipe) -> bool:
    return any(cell.raw for row in recipe.matrix for cell in row)


def _recipe_inventory_eligible(recipe: Recipe) -> bool:
    """Best-effort inventory label, not a replacement for Minecraft validation."""
    if not _recipe_has_ingredients(recipe):
        return False
    if recipe.recipe_type == 'ct_shapeless':
        return sum(1 for row in recipe.matrix for cell in row if cell.raw) <= 4
    if recipe.recipe_type != 'ct_shaped':
        return False
    return recipe.grid_w <= 2 and recipe.grid_h <= 2


def _recipe_browse_station(recipe: Recipe) -> str:
    if recipe.recipe_type == 'hypercube':
        return 'hypercube'
    if recipe.recipe_type == 'cubixcraft_shaped':
        return 'cubixcraft'
    if recipe.recipe_type == 'avaritia_extreme_shaped':
        return 'avaritia'
    if recipe.recipe_type in {'ct_shaped', 'ct_shapeless'}:
        return 'inventory' if _recipe_inventory_eligible(recipe) else 'crafting'
    return 'crafting'


def _recipe_matches_station(recipe: Recipe, station: str) -> bool:
    if station == 'all':
        return True
    if station == 'inventory':
        return recipe.recipe_type in {'ct_shaped', 'ct_shapeless'} and _recipe_inventory_eligible(recipe)
    if station == 'crafting':
        return recipe.recipe_type in {'ct_shaped', 'ct_shapeless'}
    return _recipe_browse_station(recipe) == station


def _recipe_matches_query(recipe: Recipe, query: str, catalog_entry: Any = None) -> bool:
    if not query:
        return True
    needle = query.casefold()
    output = recipe.output
    fields = (
        output.raw,
        output.base_key,
        output.canonical_key,
        output.modid,
        output.name,
        output.canonical_modid or '',
        output.canonical_name or '',
        recipe.name or '',
        recipe.recipe_group or '',
        recipe.recipe_type,
        recipe.source.path or '',
        getattr(catalog_entry, 'display_ru', '') if catalog_entry is not None else '',
        getattr(catalog_entry, 'display_en', '') if catalog_entry is not None else '',
    )
    return any(needle in str(value).casefold() for value in fields)


def _recipe_output_mod_id(recipe: Recipe) -> Optional[str]:
    """Return the output registry namespace in a stable, case-insensitive form."""
    value = recipe.output.canonical_modid or recipe.output.modid
    value = str(value or '').strip().casefold()
    return value or None


def _build_recipe_catalog_indexes(entries: list[Any]) -> tuple[dict[str, Any], dict[tuple[str, int], Any]]:
    """Index the already-loaded active item catalog without scanning or resolving."""
    raw_index: dict[str, Any] = {}
    key_meta_index: dict[tuple[str, int], Any] = {}
    for entry in entries or []:
        raw = str(getattr(entry, 'raw', '') or '').strip()
        if raw:
            raw_index.setdefault(raw, entry)
        # A key/meta fallback must not make an NBT variant look like a plain
        # item. NBT entries are therefore available only through exact raw.
        if getattr(entry, 'has_nbt', False) or str(getattr(entry, 'nbt_raw', '') or '').strip():
            continue
        key = str(getattr(entry, 'key', '') or '').strip().casefold()
        if not key:
            continue
        try:
            meta = int(getattr(entry, 'meta', 0) or 0)
        except (TypeError, ValueError):
            continue
        key_meta_index.setdefault((key, meta), entry)
    return raw_index, key_meta_index


def _catalog_entry_for_recipe(recipe: Recipe, parser: RecipeParser, indexes: tuple[dict[str, Any], dict[tuple[str, int], Any]]) -> Any:
    raw_index, key_meta_index = indexes
    output_raw = parser._strip_quantity_from_item(recipe.output.raw) or recipe.output.raw
    output_raw = str(output_raw or '').strip()
    exact = raw_index.get(output_raw)
    if exact is not None:
        return exact
    # Never fall back from an NBT-bearing output to a plain key/meta entry.
    if '.withTag(' in output_raw:
        return None
    meta_mode = getattr(getattr(recipe.output, 'meta_mode', None), 'value', 'none')
    if meta_mode == 'wildcard':
        return None
    meta = int(recipe.output.meta_value or 0) if meta_mode == 'exact' else 0
    return key_meta_index.get((recipe.output.base_key.casefold(), meta))


def _catalog_display_fields(entry: Any) -> tuple[Optional[str], Optional[str], Optional[str]]:
    if entry is None:
        return None, None, None
    return (
        str(getattr(entry, 'display_ru', '') or '') or None,
        str(getattr(entry, 'display_en', '') or '') or None,
        str(getattr(entry, 'icon_url', '') or '') or None,
    )


def _compact_recipe(recipe: Recipe, selected_station: str, catalog_entry: Any = None) -> dict[str, Any]:
    station = _recipe_browse_station(recipe)
    display_ru, display_en, icon_url = _catalog_display_fields(catalog_entry)
    return {
        'recipe_uid': recipe.recipe_uid,
        'recipe_type': recipe.recipe_type,
        'output_raw': recipe.output.raw,
        'output_amount': recipe.output.quantity,
        'recipe_group': recipe.recipe_group,
        'grid_w': recipe.grid_w,
        'grid_h': recipe.grid_h,
        'source_path': recipe.source.path,
        'name': recipe.name,
        'station': station,
        'mod_id': _recipe_output_mod_id(recipe),
        'display_ru': display_ru,
        'display_en': display_en,
        'icon_url': icon_url,
        'eligible': _recipe_matches_station(recipe, selected_station),
    }


def _resolve_recipe_items(recipe: Recipe, resolver: ItemResolver, debug_service: DebugService) -> Recipe:
    output_resolution = resolver.resolve(recipe.output)
    debug_service.record_resolver(recipe.output.raw, recipe.output.base_key, output_resolution, resolver.last_resolution_details.get(recipe.output.raw))
    recipe.output_resolution = output_resolution.__dict__
    for row in recipe.matrix:
        for cell in row:
            if cell.item is None:
                cell.resolution = None
            else:
                resolved = resolver.resolve(cell.item)
                debug_service.record_resolver(cell.item.raw, cell.item.base_key, resolved, resolver.last_resolution_details.get(cell.item.raw))
                cell.resolution = resolved.__dict__
    return recipe


def _log_api(log_service: DebugLogService, method: str, path: str, payload: dict[str, Any], status: str, started_at: float, response_body: Any = None, level: str = 'INFO') -> None:
    duration_ms = round((perf_counter() - started_at) * 1000, 2)
    details = {'method': method, 'path': path, 'payload': payload, 'status': status, 'duration_ms': duration_ms}
    if response_body is not None:
        details['response'] = response_body
    log_service.log('API', level, 'API', f'{method} {path} -> {status}', details, verbose_only=(level == 'INFO'))


def _project_root_for_catalog(config_service: ProjectConfigService) -> Path:
    config_root = config_service.config_path.resolve(strict=False).parent
    if (config_root / 'itempanel.csv').is_file() or (config_root / 'itempanel_icons').is_dir():
        return config_root
    return Path(__file__).resolve().parents[3]


def _has_itempanel_icon_catalog(catalog: ItemPanelIconCatalog) -> bool:
    return bool(catalog.last_scan_report.get('matched', 0))


def _frontend_redirect_url() -> str:
    return os.environ.get('FRONTEND_PUBLIC_URL', '/').strip() or '/'


def _first_forwarded_value(value: str) -> str:
    return value.split(',', 1)[0].strip()


def _public_request_origin(request: Request) -> str:
    proto = _first_forwarded_value(request.headers.get('x-forwarded-proto', '')).lower()
    if proto not in {'http', 'https'}:
        proto = request.url.scheme
    host = _first_forwarded_value(
        request.headers.get('x-forwarded-host')
        or request.headers.get('host')
        or request.url.netloc
    )
    return f'{proto}://{host}'.rstrip('/')


def _google_redirect_uri(request: Request) -> str:
    explicit_redirect_uri = os.environ.get('GOOGLE_REDIRECT_URI', '').strip()
    if explicit_redirect_uri:
        return explicit_redirect_uri
    request_origin = _public_request_origin(request)
    app_public_url = os.environ.get('APP_PUBLIC_URL', '').strip().rstrip('/')
    if app_public_url and urlparse(app_public_url).netloc == urlparse(request_origin).netloc:
        return f'{app_public_url}/api/auth/google/callback'
    return f'{request_origin}/api/auth/google/callback'


def _session_secret() -> str:
    return os.environ.get('AUTH_SESSION_SECRET', '').strip()


def _get_request_session(request: Request) -> dict:
    try:
        return request.session
    except AssertionError:
        return {}


def _is_public_api_path(path: str) -> bool:
    return path in {
        '/api/auth/me',
        '/api/auth/google/start',
        '/api/auth/google/recover',
        '/api/auth/google/callback',
        '/api/auth/google/finish',
        '/api/auth/logout',
    }


def _google_client_config() -> tuple[str, str]:
    client_id = os.environ.get('GOOGLE_CLIENT_ID', '').strip()
    client_secret = os.environ.get('GOOGLE_CLIENT_SECRET', '').strip()
    if not client_id or not client_secret:
        raise HTTPException(status_code=503, detail='GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required')
    return client_id, client_secret


def _sign_oauth_state(state: str) -> str:
    secret = _session_secret()
    signature = hmac.new(secret.encode('utf-8'), state.encode('utf-8'), hashlib.sha256).hexdigest()
    return f'{state}.{signature}'


def _verify_signed_oauth_state(signed_state: str | None) -> bool:
    if not signed_state or '.' not in signed_state:
        return False
    state, signature = signed_state.rsplit('.', 1)
    expected = _sign_oauth_state(state).rsplit('.', 1)[1]
    return hmac.compare_digest(signature, expected)


def _verify_oauth_state(cookie_state: str | None, returned_state: str | None) -> bool:
    if not _verify_signed_oauth_state(returned_state):
        return False
    if cookie_state:
        return hmac.compare_digest(cookie_state, returned_state)
    return True


def _cors_origins() -> list[str]:
    raw_values = [
        os.environ.get('FRONTEND_PUBLIC_URL', ''),
        os.environ.get('CORS_ALLOWED_ORIGINS', ''),
    ]
    origins: list[str] = []
    for raw_value in raw_values:
        for value in raw_value.split(','):
            origin = value.strip().rstrip('/')
            if origin and origin not in origins:
                origins.append(origin)
    return origins


def _cookie_same_site() -> str:
    configured = os.environ.get('AUTH_COOKIE_SAMESITE', '').strip().lower()
    if configured in {'lax', 'strict', 'none'}:
        return configured
    frontend_url = os.environ.get('FRONTEND_PUBLIC_URL', '').strip()
    app_url = os.environ.get('APP_PUBLIC_URL', '').strip()
    if frontend_url and app_url and urlparse(frontend_url).netloc != urlparse(app_url).netloc:
        return 'none'
    return 'lax'


def _cookie_https_only(same_site: str) -> bool:
    app_public_url = os.environ.get('APP_PUBLIC_URL', '').strip().lower()
    cookie_secure = os.environ.get('AUTH_COOKIE_SECURE', '').strip().lower()
    return (
        same_site == 'none'
        or cookie_secure in {'1', 'true', 'yes', 'on'}
        or (not cookie_secure and app_public_url.startswith('https://'))
    )


def create_app(scripts_dir: str = 'scripts', config_path: Optional[str] = None) -> FastAPI:
    parser = RecipeParser()
    config_service_base = ProjectConfigService(Path(config_path) if config_path else None)
    admin_data_root = config_service_base.data_dir if config_service_base.data_dir is not None else config_service_base.config_path.resolve(strict=False).parent
    admin_data_dir = admin_data_root / '.cubixrecipes_admin'
    runtime_data_dir_base = config_service_base.data_dir if config_service_base.data_dir is not None else config_service_base.config_path.resolve(strict=False).parent / 'data'
    
    # Initialize ServerManager
    log_service = DebugLogService(verbose=False)
    from app.services.server_manager import ServerManager
    project_root = _project_root_for_catalog(config_service_base)
    server_manager = ServerManager(admin_data_dir, runtime_data_dir_base, project_root, parser, log_service)
    from app.storage.command_reference import initialize_from_environment, append_from_environment, ReferenceUnavailable
    try:
        imported_commands = initialize_from_environment(admin_data_dir)
        if imported_commands is not None:
            print(f'Command reference: initialized {imported_commands} private records', flush=True)
    except (ReferenceUnavailable, OSError):
        # A failed import must neither expose records nor prevent recipe service startup.
        print('Command reference: private initialization failed; existing data untouched', flush=True)

    try:
        appended_commands = append_from_environment(admin_data_dir)
        if appended_commands is not None:
            print(f'Command reference: appended {appended_commands} private records', flush=True)
    except (ReferenceUnavailable, OSError):
        print('Command reference: private append failed; existing data untouched', flush=True)

    from app.machines.bootstrap import initialize_legacy_seed
    try:
        imported_machines = initialize_legacy_seed(admin_data_dir, {entry['id'] for entry in server_manager.servers})
        if imported_machines is not None:
            print(f'Machines: initialized {imported_machines} private legacy templates (review only)', flush=True)
    except Exception:
        print('Machines: private legacy initialization failed; existing data untouched', flush=True)

    from app.machines.cleanup import archive_legacy_from_environment
    try:
        archived_machines = archive_legacy_from_environment(admin_data_dir, {entry['id'] for entry in server_manager.servers})
        if archived_machines is not None:
            print(f'Machines: archived {archived_machines["archived"]} unused imported legacy templates; skipped {archived_machines["skipped"]}', flush=True)
    except Exception:
        print('Machines: private legacy cleanup failed; existing data untouched', flush=True)

    from app.staff.store import initialize as initialize_personnel
    try:
        personnel_counts = initialize_personnel(admin_data_dir)
        if personnel_counts is not None:
            print(f'Personnel: initialized {personnel_counts[0]} private staff records and {personnel_counts[1]} historical logs (read only)', flush=True)
    except Exception:
        print('Personnel: initial read unavailable; local records untouched', flush=True)

    def _current_context() -> Any:
        req = active_request.get()
        if req is None:
            return server_manager.get_context(server_manager.servers[0]['id'])
        ctx = getattr(req.state, 'server_context', None)
        if ctx is None:
            return server_manager.get_context(server_manager.servers[0]['id'])
        return ctx

    # Dynamically proxied services based on X-Server-Id
    storage = ContextProxy(_current_context, 'storage')
    asset_index = ContextProxy(_current_context, 'asset_index')
    itempanel_icon_catalog = ContextProxy(_current_context, 'itempanel_icon_catalog')
    item_catalog_service = ContextProxy(_current_context, 'item_catalog_service')
    mod_icon_atlas_service = ContextProxy(_current_context, 'mod_icon_atlas_service')
    mod_icon_atlas_build_job = ContextProxy(_current_context, 'mod_icon_atlas_build_job')
    atlas_revision_service = ContextProxy(_current_context, 'atlas_revision_service')
    item_case_alias_service = ContextProxy(_current_context, 'item_case_alias_service')
    zs_backup_service = ContextProxy(_current_context, 'zs_backup_service')
    recipe_draft_store = ContextProxy(_current_context, 'recipe_draft_store')
    recipe_draft_preferences_store = ContextProxy(_current_context, 'recipe_draft_preferences_store')
    recipe_task_store = ContextProxy(_current_context, 'recipe_task_store')
    auction_planner_store = ContextProxy(_current_context, 'auction_planner_store')
    nei_favorites_store = ContextProxy(_current_context, 'nei_favorites_store')
    resolver = ContextProxy(_current_context, 'resolver')
    custom_item_service = ContextProxy(_current_context, 'custom_item_service')
    config_service = ContextProxy(_current_context, 'config_service')
    config = ContextProxy(_current_context, 'config')

    # Path Proxies
    oredict_storage_path = PathProxy(lambda: _current_context().admin_data_dir / 'oredict.txt')
    itempanel_csv_storage_path = PathProxy(lambda: _current_context().admin_data_dir / 'itempanel' / 'itempanel.csv')
    itempanel_snbt_storage_path = PathProxy(lambda: _current_context().admin_data_dir / 'itempanel' / 'itempanel.json')
    itempanel_merged_csv_path = PathProxy(lambda: _current_context().admin_data_dir / 'itempanel' / 'itempanel_merged.csv')
    runtime_data_dir = PathProxy(lambda: _current_context().runtime_data_dir)
    
    itempanel_csv_path = PathProxy(lambda: itempanel_csv_storage_path if itempanel_csv_storage_path.is_file() else project_root / 'itempanel.csv')

    # Enable verbose log service logging if active server config dictates it
    def _update_verbose_logging_status():
        log_service.verbose = _current_context().config.verbose_debug_logging

    debug_service = DebugService(config_service_base) # Keep global debug service or delegate

    from app.auth.google_admission import GoogleAdmissionStore,AuthDatabaseMode
    auth_service = AuthService(root_admin_email=os.environ.get('ROOT_ADMIN_EMAIL', 'root.user76@gmail.com'))
    google_admission=GoogleAdmissionStore(admin_data_dir/'admission_policy.sqlite3',admin_data_dir/'staff_reader_private.sqlite3',mode_store=AuthDatabaseMode(auth_service))
    access_control_store = AccessControlStore(admin_data_dir / 'access_control.json',google_admission)
    service = RecipeService(storage, parser)


    default_ctx = server_manager.get_context(server_manager.servers[0]['id'])
    log_service.log('BACKEND', 'INFO', 'CONFIG', 'Application bootstrapped', {
        'servers': [s['id'] for s in server_manager.servers],
        'default_server': server_manager.servers[0]['id'],
        'config_file': default_ctx.config.project_config_path,
        'scripts_dir': default_ctx.config.scripts_dir,
        'verbose_debug_logging': default_ctx.config.verbose_debug_logging,
    })

    router = APIRouter(prefix='/api')

    def _attachment_headers(filename: str) -> dict[str, str]:
        return {'Content-Disposition': f"attachment; filename*=UTF-8''{quote(filename)}"}

    def _require_root_admin(request: Request) -> None:
        user = getattr(request.state, 'auth_user', {}) or {}
        if not user.get('is_root_admin'):
            raise HTTPException(status_code=403, detail='Root admin access required')

    def _active_cubix_variant_conflict(http_request: Optional[Request], file_path: Optional[str]) -> Optional[str]:
        """Return the tracked active variant id for a path, if one exists.

        The old CubixCraft overlay republishes active variants from its JSON
        store.  Letting the generic editor overwrite that file would therefore
        allow a later overlay refresh to resurrect the old source.  Until a
        CAS-based variant editor exists, tracked files are a deliberate 409
        boundary; untracked files remain fully editable.
        """
        if http_request is None or not file_path:
            return None
        context = getattr(http_request.state, 'server_context', None)
        if context is None:
            return None
        variants_path = Path(context.admin_data_dir) / 'cubixcraft_variants.json'
        try:
            payload = json.loads(variants_path.read_text(encoding='utf-8'))
        except FileNotFoundError:
            return None
        except (OSError, ValueError, TypeError) as exc:
            raise HTTPException(status_code=503, detail='CubixCraft variant state is unreadable; refusing to overwrite the file') from exc
        if not isinstance(payload, list):
            return None
        def _path_keys(value: str) -> set[str]:
            path = Path(value).expanduser()
            keys = {os.path.normpath(str(path)).replace('\\', '/')}
            if path.is_absolute():
                keys.add(str(path.resolve(strict=False)).replace('\\', '/'))
            else:
                config = getattr(context, 'config', None)
                scripts_dir = getattr(config, 'scripts_dir', None)
                if scripts_dir:
                    keys.add(str((Path(scripts_dir) / path).resolve(strict=False)).replace('\\', '/'))
            return keys

        target_keys = _path_keys(str(file_path))
        for variant in payload:
            if not isinstance(variant, dict) or not variant.get('active'):
                continue
            candidate = variant.get('filePath')
            if not isinstance(candidate, str):
                continue
            if target_keys.intersection(_path_keys(candidate)):
                return str(variant.get('id') or '') or 'active'
        return None

    def _reject_active_cubix_variant_edit(http_request: Optional[Request], file_path: Optional[str], recipe_type: Optional[str] = None) -> None:
        if recipe_type not in {None, 'cubixcraft_shaped'}:
            return
        variant_id = _active_cubix_variant_conflict(http_request, file_path)
        if variant_id:
            raise HTTPException(
                status_code=409,
                detail=(
                    'This .zs file contains an active CubixCraft variant '
                    f'({variant_id}). Edit it in the CubixCraft variant editor '
                    'or deactivate/sync the variant first.'
                ),
            )

    def _auth_unavailable(*, transient_lookup: bool = False) -> JSONResponse:
        # Unavailable infrastructure is not evidence that the signed session
        # expired. Preserve it and never publish a definitive logout result.
        config = auth_service.public_config()
        if transient_lookup:
            config['auth_retryable'] = True
        return JSONResponse(
            {'detail': 'Authentication temporarily unavailable', **config},
            status_code=503,
            headers={'Cache-Control': 'no-store'},
        )

    def _via_frontend(request: Request) -> bool:
        front = configured_trial_origins()
        return bool(front and request.headers.get(front_login.PROXY_HEADER) == front.frontend)

    def _browser_user(request: Request, *, renew: bool = False):
        session = _get_request_session(request)
        opaque = request.cookies.get(browser_auth.COOKIE) if _via_frontend(request) else None
        if opaque is not None:
            # Never fall back to a legacy cookie after revocation/expiration.
            return auth_service.get_browser_user(opaque, renew=renew)
        user_id = session.get('user_id')
        if not user_id:
            reason = 'invalid_legacy_session' if request.cookies.get('session') else 'missing_cookie'
            return None, reason, False
        user = auth_service.get_user(int(user_id))
        return user, 'legacy_active' if user else 'missing_identity', False

    @router.get('/auth/me')
    def auth_me(request: Request, response: Response):
        response.headers['Cache-Control'] = 'no-store'
        response.headers.add_vary_header('Cookie')
        auth_service.ensure_connected()
        if not auth_service.is_configured:
            return _auth_unavailable()
        try:
            user, reason, renewed = _browser_user(request, renew=True)
            if user is not None and _via_frontend(request):
                if reason == 'legacy_active':
                    # Migrate only a still-valid signed session. New sessions
                    # survive signing-key changes and are revocable in the DB.
                    token = auth_service.issue_browser_session(user.id)
                    browser_auth.set_cookie(response, token)
                    _get_request_session(request).clear()
                    reason = 'active'
                elif renewed:
                    browser_auth.set_cookie(response, request.cookies[browser_auth.COOKIE])
        except Exception:
            # Temporary DB error must not delete either cookie or be mistaken
            # for a verified logout by the frontend.
            return _auth_unavailable(transient_lookup=True)
        bot_username=(os.environ.get('STAFF_TELEGRAM_BOT_USERNAME') or '').strip().lstrip('@')
        bot_username=bot_username if re.fullmatch(r'[A-Za-z0-9_]{5,32}',bot_username) else None
        if user is None:
            return {'telegram_bot_username':bot_username,'admission_mode':access_control_store.admission_mode(),'authenticated':False, 'user':None, 'access_allowed':False, 'session_status':reason,
                    **{'whitelist_enabled':access_control_store.load().whitelist_enabled}, **auth_service.public_config()}
        user_payload = user.as_dict()
        admission=access_control_store.decision(user_payload)
        if admission['mode']=='google_sheet' and not admission['allowed']:
            # Account identification is permitted; avoid resolving protected
            # workspace/server permissions for an unadmitted OAuth identity.
            user_payload={**user_payload,'permissions':[]}
            return {'authenticated':True,'user':user_payload,'access_allowed':False,'admission_mode':'google_sheet',
                    'access_denied_reason':admission['reason'],'telegram_bot_username':bot_username,'session_status':reason,
                    'whitelist_enabled':access_control_store.load().whitelist_enabled,**auth_service.public_config()}
        from app.auth.hybrid_access import resolve_user
        ids=[s['id'] for s in server_manager.servers]
        selected=request.headers.get('X-Server-Id') or (ids[0] if ids else None)
        if selected not in ids:selected=None
        if user_payload.get('access_mode') not in (None,'legacy'):
            user_payload=resolve_user(auth_service,admin_data_dir,user_payload,selected,server_ids=ids,include_server_access=True)
            user_payload.pop('_staff_permissions_by_server',None)
        if admission['mode']=='manual':admission=access_control_store.decision(user_payload)
        return {'authenticated':True, 'user':user_payload, 'access_allowed':admission['allowed'],
                'admission_mode':admission['mode'],'access_denied_reason':admission['reason'],'telegram_bot_username':bot_username,
                'session_status':reason, **(access_control_store.as_dict() if user.is_root_admin else {'whitelist_enabled':access_control_store.load().whitelist_enabled}), **auth_service.public_config()}

    @router.get('/auth/google/start')
    def google_auth_start(request: Request, choose_account: bool = False, return_app: bool = False, return_front: bool = False, recover_session: bool = False):
        auth_service.ensure_connected()
        if not auth_service.is_configured:
            return _auth_unavailable()
        client_id, _client_secret = _google_client_config()
        front = configured_trial_origins() if return_front else None
        if return_front and (return_app or not front or request.headers.get(front_login.PROXY_HEADER) != front.frontend):
            raise HTTPException(status_code=400, detail='Frontend login unavailable on this origin')
        if return_app:
            trial = configured_trial_origins()
            if not trial or _public_request_origin(request) != trial.backend or _google_redirect_uri(request) != trial.callback:
                raise HTTPException(status_code=400, detail='First-party trial login unavailable on this origin')
        binding = None
        if front:
            payload, binding = front_login.new_state_payload(recovery=recover_session and not choose_account)
        else:
            payload = make_trial_state_payload() if return_app else secrets.token_urlsafe(32)
        state = _sign_oauth_state(payload)
        if front:
            try:
                auth_service.begin_frontend_login(state)
            except Exception:
                return _auth_unavailable(transient_lookup=True)
        auth_params = {
            "client_id": client_id,
            "redirect_uri": front.callback if front else _google_redirect_uri(request),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
        }
        if choose_account:
            auth_params["prompt"] = "select_account"
        auth_url = f'{GOOGLE_AUTH_URL}?{urlencode(auth_params)}'
        # Legacy cookies belong to the backend host and cannot be read by the
        # frontend or a blocked third-party fetch. The explicit normal login
        # action starts a top-level, first-party recovery navigation instead.
        if front and recover_session and not choose_account:
            auth_url = front.backend+'/api/auth/google/recover?'+urlencode({'state':state})
        response = RedirectResponse(auth_url)
        # The trial cookie is created in a top-level HTTPS navigation and
        # returned on Google's top-level GET callback, not as third-party
        # subresource state. Lax is sufficient and prevents cross-site POSTs.
        same_site = 'lax' if return_app or front else _cookie_same_site()
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.set_cookie(
            front_login.COOKIE if front else OAUTH_STATE_COOKIE,
            state+'~'+binding if binding else state,
            max_age=600,
            httponly=True,
            secure=bool(return_app or front or _cookie_https_only(same_site)),
            samesite=same_site,
            path=front_login.COOKIE_PATH if front else '/',
        )
        return response

    @router.get('/auth/google/recover')
    def google_auth_recover(request: Request, state: str = ''):
        front = configured_trial_origins()
        if (not front or _public_request_origin(request) != front.backend
                or request.headers.get(front_login.PROXY_HEADER)
                or not front_login.is_recovery_state(state) or not front_login.fresh_state(state)
                or not _verify_signed_oauth_state(state)):
            raise HTTPException(status_code=400, detail='Frontend session recovery expired or invalid. Start login again.')
        auth_service.ensure_connected()
        if not auth_service.is_configured:
            return _auth_unavailable()
        try:
            # User ID only from the verified host-only cookie; never from the
            # URL or the frontend identity cache. Whitelist is checked again by
            # every protected request and by /auth/me before rendering a private workspace.
            user_id = _get_request_session(request).get('user_id')
            user = auth_service.get_user(int(user_id)) if user_id else None
            if user and access_control_store.is_allowed(user.as_dict()):
                ticket = auth_service.issue_frontend_login(state, user.id)
                if not ticket:
                    raise HTTPException(status_code=400, detail='Frontend login already used or expired.')
                # Preserve the source legacy session: clearing it here would
                # let an unrelated signed state force a backend-host logout.
                # Recovery is only explicitly initiated by the user; sign-out
                # on the frontend never triggers it automatically.
                return RedirectResponse(front.frontend+'/api/auth/google/finish?'+urlencode({'ticket':ticket}),
                                        headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        except HTTPException:
            raise
        except Exception:
            return _auth_unavailable(transient_lookup=True)
        client_id, _client_secret = _google_client_config()
        return RedirectResponse(f'{GOOGLE_AUTH_URL}?'+urlencode({
            'client_id':client_id, 'redirect_uri':front.callback, 'response_type':'code',
            'scope':'openid email profile', 'state':state,
        }), headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})

    @router.get('/auth/google/callback', name='google_auth_callback')
    async def google_auth_callback(request: Request):
        await run_in_threadpool(auth_service.ensure_connected)
        if not auth_service.is_configured:
            return _auth_unavailable()
        error = request.query_params.get('error')
        if error:
            raise HTTPException(status_code=400, detail=f'Google OAuth failed: {error}')
        code = request.query_params.get('code')
        state = request.query_params.get('state')
        if not code:
            raise HTTPException(status_code=400, detail='Google OAuth callback did not include code')
        cookie_state = request.cookies.get(OAUTH_STATE_COOKIE)
        trial = None
        front = configured_trial_origins() if front_login.is_front_state(state) else None
        if front_login.is_front_state(state):
            if (not front or _public_request_origin(request) != front.backend
                    or _google_redirect_uri(request) != front.callback
                    or not _verify_signed_oauth_state(state) or not front_login.fresh_state(state)):
                raise HTTPException(status_code=400, detail='Frontend login expired or invalid. Start login again.')
        if is_trial_state(state):
            trial = configured_trial_origins()
            # Strongly bind the optional return target to a fresh signed
            # nonce and the browser's HttpOnly state cookie on this host.
            if (not trial or _public_request_origin(request) != trial.backend
                    or _google_redirect_uri(request) != trial.callback
                    or not cookie_state or not trial_state_is_fresh(state)):
                raise HTTPException(status_code=400, detail='First-party trial login expired or invalid. Start login again.')
        if not front and not _verify_oauth_state(cookie_state, state):
            raise HTTPException(status_code=400, detail='Google OAuth state mismatch. Start login again.')
        client_id, client_secret = _google_client_config()
        try:
            import httpx
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f'Google OAuth HTTP client is not installed: {exc.__class__.__name__}: {exc}') from exc
        async with httpx.AsyncClient(timeout=15) as client:
            token_response = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    'code': code,
                    'client_id': client_id,
                    'client_secret': client_secret,
                    'redirect_uri': _google_redirect_uri(request),
                    'grant_type': 'authorization_code',
                },
            )
            if token_response.status_code >= 400:
                raise HTTPException(status_code=400, detail=f'Google token exchange failed: {token_response.text[:300]}')
            token = token_response.json()
            userinfo_response = await client.get(
                GOOGLE_USERINFO_URL,
                headers={'Authorization': f"Bearer {token.get('access_token', '')}"},
            )
            if userinfo_response.status_code >= 400:
                raise HTTPException(status_code=400, detail=f'Google userinfo failed: {userinfo_response.text[:300]}')
            profile = dict(userinfo_response.json())
        if profile.get('email_verified') is not True:
            raise HTTPException(status_code=403, detail='Google account email is not verified')
        try:user = auth_service.upsert_google_user(profile)
        except ValueError:
            raise HTTPException(403,'Этот Google-аккаунт не совпадает с зарегистрированной учётной записью. Обратитесь к владельцу для восстановления доступа.') from None
        if front:
            try:
                ticket = auth_service.issue_frontend_login(state, user.id)
            except Exception:
                return _auth_unavailable(transient_lookup=True)
            if not ticket:
                raise HTTPException(status_code=400, detail='Frontend login already used or expired.')
            return RedirectResponse(front.frontend+'/api/auth/google/finish?'+urlencode({'ticket':ticket}),
                                    headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        session = _get_request_session(request)
        session.clear()
        session['user_id'] = user.id
        session['user_email'] = user.email
        response = RedirectResponse(trial.app_url if trial else _frontend_redirect_url())
        response.delete_cookie(OAUTH_STATE_COOKIE)
        return response

    @router.get('/auth/google/finish')
    def google_auth_finish(request: Request, ticket: str = ''):
        front = configured_trial_origins()
        state = front_login.browser_state(request.cookies.get(front_login.COOKIE))
        if (not front or request.headers.get(front_login.PROXY_HEADER) != front.frontend
                or not front_login.is_front_state(state) or not front_login.fresh_state(state)
                or not _verify_signed_oauth_state(state)):
            raise HTTPException(status_code=400, detail='Frontend login expired or invalid. Start login again.')
        auth_service.ensure_connected()
        if not auth_service.is_configured:
            return _auth_unavailable()
        try:
            user_id = auth_service.consume_frontend_login(state, ticket)
            user = auth_service.get_user(user_id) if user_id is not None else None
        except Exception:
            return _auth_unavailable(transient_lookup=True)
        if not user:
            raise HTTPException(status_code=400, detail='Frontend login expired or already used.')
        try:
            token = auth_service.issue_browser_session(user.id, request.cookies.get(browser_auth.COOKIE))
        except Exception:
            return _auth_unavailable(transient_lookup=True)
        _get_request_session(request).clear()
        response = RedirectResponse(front.frontend+'/', headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        browser_auth.set_cookie(response, token)
        response.delete_cookie(front_login.COOKIE, path=front_login.COOKIE_PATH, secure=True, httponly=True, samesite='lax')
        return response

    @router.post('/auth/logout')
    def auth_logout(request: Request, response: Response):
        response.headers['Cache-Control'] = 'no-store'
        if _via_frontend(request) and browser_auth.COOKIE in request.cookies:
            auth_service.ensure_connected()
            if not auth_service.is_configured:
                return _auth_unavailable()
            try:
                auth_service.revoke_browser_session(request.cookies[browser_auth.COOKIE])
            except Exception:
                return _auth_unavailable(transient_lookup=True)
            browser_auth.clear_cookie(response)
        _get_request_session(request).clear()
        return {'ok': True}

    @router.post('/auth/identity')
    def claim_nickname(request: Request, payload: dict):
        from app.auth.role_policy import claim
        try:
            with auth_service._require_session_factory()() as session:
                return claim(session,request.state.auth_user['id'],payload.get('nickname'),payload.get('server'))
        except ValueError as exc: raise HTTPException(422,str(exc)) from exc

    @router.get('/admin/rank-policy')
    def rank_policy(request: Request):
        from app.auth.role_policy import policy
        _require_root_admin(request)
        with auth_service._require_session_factory()() as session: return policy(session)

    @router.put('/admin/rank-policy')
    def update_rank_policy(request: Request,payload:dict):
        from app.auth.role_policy import save
        _require_root_admin(request)
        try:
            with auth_service._require_session_factory()() as session: return save(session,payload)
        except RuntimeError as exc: raise HTTPException(409,str(exc)) from exc
        except ValueError as exc: raise HTTPException(422,str(exc)) from exc

    @router.post('/admin/users/{user_id}/identity')
    def review_nickname(user_id:int,request:Request,payload:dict):
        from app.auth.role_policy import review
        from app.auth.identity_claims import StaleClaim
        _require_root_admin(request)
        if type(payload.get('approve')) is not bool: raise HTTPException(422,'Выберите действие')
        try:
            with auth_service._require_session_factory()() as session:
                result=review(session,user_id,payload['approve'],payload.get('role','default'))
            result['admitted_manually']=False
            if payload['approve'] and payload.get('admit') is True and access_control_store.admission_mode()=='manual':
                approved_user=auth_service.get_user(user_id)
                if approved_user is not None:
                    try:result['admitted_manually']=access_control_store.admit(approved_user.email) is True
                    except Exception:result['admission_warning']='Ник подтверждён; не удалось обновить ручной допуск'
            return result
        except StaleClaim as exc: raise HTTPException(409,str(exc)) from None
        except ValueError as exc: raise HTTPException(422,str(exc)) from exc

    @router.get('/admin/users')
    def admin_list_users(request: Request):
        _require_root_admin(request)
        from app.staff import store as staff_domain
        from app.staff.source import ROLES
        from app.auth.ranks import RANKS
        directory=Path(request.state.server_context.admin_data_dir).resolve().parent.parent
        members={}
        if (directory/'personnel.sqlite3').is_file():
            try: members=staff_domain.Store(directory/'personnel.sqlite3').read()['members']
            except Exception: pass
        result=[]
        for user in auth_service.list_users():
            item=user.as_dict()
            ident=user.identity or {}
            server={'hitech':'HiTech','hitech-mobile':'HiTech-Mobile'}.get(ident.get('server'))
            match=members.get(str(server)+':'+str(ident.get('nickname') or '').casefold())
            if match and match.get('active') and match.get('source_role') in ROLES:
                item['suggested_role']=list(RANKS)[1+ROLES.index(match['source_role'])]
            result.append(item)
        return {'users':result}

    @router.patch('/admin/users/{user_id}/role')
    def admin_update_user_role(user_id: int, request: RoleUpdateRequest, http_request: Request):
        _require_root_admin(http_request)
        try:
            user = auth_service.set_user_role(user_id, request.role)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail='User not found') from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {'ok': True, 'user': user.as_dict()}

    @router.get('/admin/access')
    def admin_access_control(request:Request):
        _require_root_admin(request)
        return access_control_store.as_dict()

    @router.put('/admin/access')
    def admin_update_access_control(request: AccessControlRequest, http_request: Request):
        _require_root_admin(http_request)
        updated = access_control_store.save(request.model_dump())
        log_service.log('BACKEND', 'INFO', 'AUTH', 'Access control updated', {'whitelist_enabled':updated.whitelist_enabled,'whitelist_count':len(updated.whitelist_emails)})
        return {'ok': True, **access_control_store.as_dict(updated)}

    def _admission_summary(result):
        manual=access_control_store.load()
        return {**result,'manual':{'whitelist_enabled':manual.whitelist_enabled,'whitelist_count':len(manual.whitelist_emails)}}

    @router.get('/admin/admission-policy')
    def owner_admission_status(request:Request,response:Response):
        _require_root_admin(request);response.headers['Cache-Control']='no-store'
        return _admission_summary(google_admission.status())

    @router.post('/admin/admission-policy/preview')
    def owner_admission_preview(request:Request,response:Response):
        _require_root_admin(request);response.headers['Cache-Control']='no-store'
        return _admission_summary(google_admission.preview())

    @router.put('/admin/admission-policy')
    def owner_admission_apply(request:Request,response:Response,payload:dict):
        from app.auth.google_admission import AdmissionUnavailable
        _require_root_admin(request);response.headers['Cache-Control']='no-store'
        try:return _admission_summary(google_admission.apply(payload))
        except AdmissionUnavailable as exc:raise HTTPException(409,str(exc)) from None
        except ValueError as exc:raise HTTPException(422,str(exc)) from None
        except Exception:raise HTTPException(503,'Настройки допуска недоступны') from None

    @router.get('/admin/tasks/assignees')
    def task_assignees(request:Request):
        return {'users': [{'id':u.id,'email':u.email,'name':u.name,'role':u.role,'is_root_admin':u.is_root_admin} for u in auth_service.list_users() if u.is_root_admin or u.identity and u.identity['status'] in ('legacy','verified')]}

    @router.get('/admin/tasks')
    def admin_list_recipe_tasks():
        try:
            return recipe_task_store.list_board()
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    @router.post('/admin/tasks')
    def admin_create_recipe_task(request: Request, payload: RecipeTaskRequest):
        user = request.state.auth_user
        try:
            task = recipe_task_store.create(payload.model_dump(), user['email'])
        except RecipeTaskConflict as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'TASKS', 'Recipe task created', {'task_id': task['id'], 'item_raw': task['itemRaw'], 'created_by': user['email']})
        return {'ok': True, 'task': task}

    @router.patch('/admin/tasks/{task_id}')
    def admin_update_recipe_task(task_id: str, request: Request, payload: RecipeTaskPatchRequest):
        user = request.state.auth_user
        try:
            task = recipe_task_store.update(task_id, payload.model_dump(exclude_unset=True), user['email'])
        except KeyError as exc:
            raise HTTPException(status_code=404, detail='Task not found') from exc
        except RecipeTaskStale as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except RecipeTaskConflict as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'TASKS', 'Recipe task updated', {'task_id': task['id'], 'status': task['status'], 'updated_by': user['email']})
        return {'ok': True, 'task': task}

    @router.put('/admin/tasks/order')
    def admin_reorder_recipe_tasks(request: Request, payload: RecipeTaskOrderRequest):
        user = request.state.auth_user
        try:
            tasks = recipe_task_store.reorder([item.model_dump() for item in payload.tasks], user['email'])
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return {'ok': True, 'tasks': tasks}

    @router.put('/admin/tasks/board')
    def admin_update_recipe_task_board(payload: RecipeTaskBoardRequest):
        try:
            return {'ok': True, **recipe_task_store.save_board_mode(payload.boardMode)}
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

    @router.delete('/admin/tasks/{task_id}')
    def admin_delete_recipe_task(task_id: str):
        try:
            recipe_task_store.delete(task_id)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail='Task not found') from exc
        except RecipeTaskConflict as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RecipeTaskStorageError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return {'ok': True}

    @router.get('/admin/auction-planner')
    def admin_get_auction_planner():
        return auction_planner_store.get_state()

    @router.put('/admin/auction-planner')
    def admin_save_auction_planner(request: Request, payload: AuctionPlannerRequest):
        user = request.state.auth_user
        saved = auction_planner_store.save_state(payload.state)
        log_service.log('BACKEND', 'INFO', 'AUCTIONS', 'Auction planner saved', {
            'updated_by': user['email'],
            'day_folders': len(saved.get('state', {}).get('dayFolders', [])),
        })
        return {'ok': True, **saved}

    @router.get('/nei/favorites')
    def get_nei_favorites(request: Request):
        user = request.state.auth_user
        return nei_favorites_store.get_board(user['email'])

    @router.put('/nei/favorites')
    def update_nei_favorites(request: Request, payload: NeiFavoritesRequest):
        user = request.state.auth_user
        board = nei_favorites_store.save_board(user['email'], payload.model_dump())
        return {'ok': True, **board}

    @router.get('/admin/mod-icons')
    def admin_mod_icons_status():
        return mod_icon_atlas_service.status()

    @router.post('/admin/atlas/v2/revisions/build')
    def admin_build_atlas_v2_revision(request: Request):
        _require_root_admin(request)
        return {'ok': True, **atlas_revision_service.start_build()}

    @router.post('/admin/itempanel/csv')
    async def admin_upload_itempanel_csv(request: Request, filename: str = ''):
        upload_name = filename or request.headers.get('x-itempanel-filename', '')
        if upload_name and not upload_name.lower().endswith('.csv'):
            raise HTTPException(status_code=400, detail='Only .csv itempanel files are supported')
        content = await request.body()
        if not content.strip():
            raise HTTPException(status_code=400, detail='CSV file is empty')
        target = itempanel_csv_storage_path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        itempanel_icon_catalog.csv_path = target
        item_catalog_service.csv_path = target
        item_catalog_service.invalidate_merged()
        itempanel_icon_catalog.scan()
        item_catalog_service.scan()
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Itempanel CSV uploaded', {
            'path': str(target),
            'scan': itempanel_icon_catalog.last_scan_report,
            'catalog': item_catalog_service.last_scan_report,
        })
        atlas_v2_build = atlas_revision_service.start_build()
        return {
            'ok': True,
            'path': str(target),
            'scan': itempanel_icon_catalog.last_scan_report,
            'catalog_summary': item_catalog_service.last_scan_report,
            'atlas': itempanel_icon_catalog.get_atlas_manifest(),
            'atlas_v2': atlas_v2_build,
        }

    @router.post('/admin/itempanel/json')
    async def admin_upload_itempanel_json(request: Request, filename: str = ''):
        upload_name = filename or request.headers.get('x-itempanel-filename', '')
        if upload_name and not upload_name.lower().endswith('.json'):
            raise HTTPException(status_code=400, detail='Only itempanel.json files are supported')
        content = await request.body()
        try:
            item_catalog_service.snbt_path = itempanel_snbt_storage_path
            summary = item_catalog_service.upload_snbt_json(content)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Itempanel JSON/SNBT uploaded', {'path': str(item_catalog_service.snbt_path), 'catalog': summary})
        return {'ok': True, 'path': str(item_catalog_service.snbt_path), 'summary': summary}

    @router.post('/admin/itempanel/merge')
    def admin_merge_itempanel_files():
        try:
            summary = item_catalog_service.merge_csv_and_snbt()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Itempanel CSV and JSON/SNBT merged', {
            'path': str(item_catalog_service.merged_csv_path),
            'catalog': summary,
        })
        return {'ok': True, 'path': str(item_catalog_service.merged_csv_path), 'summary': summary}

    @router.post('/admin/oredict/upload')
    async def admin_upload_oredict(request: Request):
        content = await request.body()
        if not content.strip():
            raise HTTPException(status_code=400, detail='oredict.txt is empty')
        oredict_storage_path.parent.mkdir(parents=True, exist_ok=True)
        oredict_storage_path.write_bytes(content)
        item_catalog_service.oredict_path = oredict_storage_path
        item_catalog_service.scan()
        groups, reverse = build_oredict_indexes(oredict_storage_path)
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'OreDict uploaded', {
            'path': str(oredict_storage_path),
            'groups': len(groups),
            'reverse_keys': len(reverse),
        })
        return {
            'ok': True,
            'path': str(oredict_storage_path),
            'groups': len(groups),
            'reverse_keys': len(reverse),
        }

    @router.get('/api/oredict/groups')
    def api_oredict_groups():
        if not oredict_storage_path.is_file():
            return {'groups': {}, 'available': False}
        groups, _ = build_oredict_indexes(oredict_storage_path)
        return {'groups': groups, 'available': True}

    @router.get('/api/oredict/item/{item_key:path}')
    def api_oredict_item(item_key: str):
        if not oredict_storage_path.is_file():
            return {'groups': [], 'available': False}
        _, reverse = build_oredict_indexes(oredict_storage_path)
        normalised = item_key.lower()
        return {'item_key': normalised, 'groups': reverse.get(normalised, []), 'available': True}

    @router.get('/admin/itempanel/merged')
    def admin_itempanel_merged_csv():
        try:
            content = item_catalog_service.read_merged_csv_bytes()
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        headers = {'Content-Disposition': "inline; filename*=UTF-8''itempanel_merged.csv"}
        return Response(content=content, media_type='text/csv; charset=utf-8', headers=headers)

    @router.post('/admin/mod-icons/archive')
    async def admin_upload_mod_icons_archive(request: Request, filename: str = '', replace: bool = False):
        archive_name = filename or request.headers.get('x-archive-filename', '')
        content = await request.body()
        try:
            uploaded = mod_icon_atlas_service.upload_archive(archive_name, content, replace=replace)
        except ArchiveAlreadyExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except InvalidModIconArchiveError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Mod icon archive uploaded', uploaded)
        return {'ok': True, 'archive': uploaded, 'status': mod_icon_atlas_service.status()}

    @router.get('/admin/mod-icons/archive')
    def admin_download_mod_icons_archive(filename: str = ''):
        try:
            content = mod_icon_atlas_service.read_archive(filename)
        except ArchiveNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except InvalidModIconArchiveError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        safe_name = Path(filename).name
        headers = {'Content-Disposition': f"attachment; filename*=UTF-8''{quote(safe_name)}"}
        return Response(content=content, media_type='application/zip', headers=headers)

    @router.delete('/admin/mod-icons/archive')
    def admin_delete_mod_icons_archive(filename: str = ''):
        try:
            deleted = mod_icon_atlas_service.delete_archive(filename)
        except ArchiveNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except InvalidModIconArchiveError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Mod icon archive deleted', deleted)
        return {'ok': True, 'archive': deleted, 'status': mod_icon_atlas_service.status()}

    @router.post('/admin/mod-icons/archive/clean')
    def admin_clean_mod_icons_archive(filename: str = ''):
        try:
            cleaned = mod_icon_atlas_service.clean_archive(filename)
        except ArchiveNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except InvalidModIconArchiveError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Mod icon archive cleaned', {
            'name': cleaned.get('name'),
            'removed': cleaned.get('removed'),
            'kept': cleaned.get('kept'),
        })
        return {'ok': True, 'cleanup': cleaned, 'status': mod_icon_atlas_service.status()}

    @router.post('/admin/mod-icons/generate')
    def admin_generate_mod_icon_atlases():
        job = mod_icon_atlas_build_job.start(on_ready=atlas_revision_service.start_build)
        # Do not return a previous manifest while a new build is queued. The
        # frontend must wait for this job, otherwise it could keep displaying
        # stale ZIP atlas coordinates after an archive upload.
        manifest = mod_icon_atlas_service.read_manifest() if job.get('status') == 'ready' else None
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Mod icon atlas generation queued', {'job_id': job.get('jobId')})
        return {'ok': True, 'job': job, 'manifest': manifest}

    @router.get('/admin/mod-icons/generate/status')
    def admin_mod_icon_atlas_generation_status():
        return mod_icon_atlas_build_job.status()

    @router.get('/admin/item-case-aliases')
    def admin_item_case_alias_report():
        report = item_case_alias_service.load_report()
        return {'ok': True, 'report': report}

    @router.get('/item-case-aliases')
    def item_case_alias_report():
        report = item_case_alias_service.load_report()
        return {'ok': True, 'report': report}

    def _item_case_alias_sources() -> list[tuple[str, str]]:
        sources: list[tuple[str, str]] = []
        for item in storage.list_managed_zs_files():
            raw_path = str(item.get('path', ''))
            if not raw_path:
                continue
            try:
                file_path, text = storage.read_zs_file(raw_path)
            except ValueError:
                continue
            sources.append((file_path.name, text))
        return sources

    @router.post('/admin/item-case-aliases/generate')
    def admin_generate_item_case_alias_report():
        report = item_case_alias_service.build(_item_case_alias_sources(), source_label='\u041e\u0431\u043b\u0430\u043a\u043e')
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Item case alias report generated', report.get('summary', {}))
        return {'ok': True, 'report': report}

    @router.post('/admin/item-case-aliases/manual')
    def admin_save_item_case_manual_alias(request: ItemCaseAliasManualRequest):
        try:
            item_case_alias_service.save_manual_item_alias(request.lower_key, request.original)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        report = item_case_alias_service.build(_item_case_alias_sources(), source_label='\u041e\u0431\u043b\u0430\u043a\u043e')
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Manual item case alias saved', {'lower_key': request.lower_key, 'original': request.original})
        return {'ok': True, 'report': report}

    @router.post('/admin/item-case-aliases/fml-log')
    async def admin_upload_item_case_fml_log(request: Request, filename: str = ''):
        upload_name = filename or request.headers.get('x-fml-log-filename', '')
        if upload_name and not upload_name.lower().endswith('.log'):
            raise HTTPException(status_code=400, detail='Only .log files are supported')
        content = await request.body()
        if not content.strip():
            raise HTTPException(status_code=400, detail='Log file is empty')
        log_aliases = item_case_alias_service.save_fml_log_aliases(upload_name or 'fml-client-latest.log', content)
        report = item_case_alias_service.build(_item_case_alias_sources(), source_label='\u041e\u0431\u043b\u0430\u043a\u043e')
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'FML item case alias log uploaded', {
            'filename': log_aliases.get('sourceFilename'),
            'totalMatches': log_aliases.get('totalMatches'),
            'aliases': log_aliases.get('aliases'),
        })
        return {'ok': True, 'report': report, 'log': log_aliases}

    @router.get('/admin/mod-icons/atlases/{filename}')
    def admin_mod_icon_atlas_png(filename: str):
        content = mod_icon_atlas_service.read_atlas_png(filename)
        if content is None:
            raise HTTPException(status_code=404, detail='Mod icon atlas is not available')
        return Response(content=content, media_type='image/png')

    @router.get('/mod-icons/atlas')
    def mod_icon_atlas_manifest():
        manifest = mod_icon_atlas_service.read_manifest()
        revision = str((manifest or {}).get('revision') or '')
        headers = {'Cache-Control': 'no-cache'}
        if revision:
            headers['ETag'] = f'"{revision}"'
        return JSONResponse(content={'manifest': manifest}, headers=headers)

    @router.get('/mod-icons/atlases/{filename}')
    def mod_icon_atlas_png(filename: str):
        content = mod_icon_atlas_service.read_atlas_png(filename)
        if content is None:
            raise HTTPException(status_code=404, detail='Mod icon atlas is not available')
        manifest = mod_icon_atlas_service.read_manifest()
        revision = str((manifest or {}).get('revision') or '')
        headers = {
            'Cache-Control': 'public, max-age=31536000, immutable' if revision else 'no-cache',
        }
        if revision:
            headers['ETag'] = f'"{revision}:{filename}"'
        return Response(content=content, media_type='image/png', headers=headers)

    @router.get('/atlas/v2/meta')
    def atlas_v2_meta():
        return atlas_revision_service.read_active_meta() or {
            'schemaVersion': 2,
            'status': 'empty',
            'activeRevision': None,
            'serverId': _current_context().server_id,
        }

    @router.get('/atlas/v2/index')
    def atlas_v2_index():
        return atlas_revision_service.read_active_index() or {
            'schemaVersion': 2,
            'revision': None,
            'candidates': [],
            'pages': [],
            'registry': {
                'catalogEntries': 0,
                'zipIcons': 0,
                'mappedZipIcons': 0,
                'unmappedZipIcons': 0,
                'mappedCandidates': 0,
            },
        }

    @router.get('/atlas/v2/candidates/{raw:path}')
    def atlas_v2_candidates(raw: str):
        meta = atlas_revision_service.read_active_meta() or {}
        return {
            'revision': meta.get('activeRevision') or meta.get('revision'),
            'raw': raw,
            'candidates': atlas_revision_service.read_candidates(raw),
        }

    @router.get('/atlas/v2/pages/{page}')
    def atlas_v2_page(page: str, revision: str = ''):
        content = atlas_revision_service.read_page(page, revision or None)
        if content is None:
            raise HTTPException(status_code=404, detail='Atlas v2 page is not available')
        headers = {'Cache-Control': 'public, max-age=31536000, immutable' if revision else 'no-cache'}
        return Response(content=content, media_type='image/png', headers=headers)

    @router.get('/atlas/v2/revisions')
    def atlas_v2_revisions():
        return atlas_revision_service.list_revisions()

    @router.post('/atlas/v2/revisions/{revision}/activate')
    def atlas_v2_activate_revision(revision: str, request: Request):
        _require_root_admin(request)
        try:
            meta = atlas_revision_service.activate(revision)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        return {'ok': True, 'revision': revision, 'meta': meta}

    @router.post('/admin/atlas/v2/revisions/prune')
    def admin_prune_atlas_v2_revisions(request: Request, keep: int = 3, min_age_hours: float = 24):
        _require_root_admin(request)
        if keep < 1 or keep > 100:
            raise HTTPException(status_code=400, detail='keep must be between 1 and 100')
        if min_age_hours < 0 or min_age_hours > 24 * 365:
            raise HTTPException(status_code=400, detail='min_age_hours is outside the supported range')
        return {'ok': True, **atlas_revision_service.prune_revisions(keep=keep, min_age_hours=min_age_hours)}

    @router.get('/admin/zs-cloud/files')
    def admin_list_zs_cloud_files():
        return {'files': storage.list_managed_zs_files()}

    @router.get('/admin/zs-cloud/files/download')
    def admin_download_zs_cloud_file(path: str):
        try:
            file_path, text = storage.read_zs_file(path)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return Response(content=text.encode('utf-8'), media_type='text/plain; charset=utf-8', headers=_attachment_headers(file_path.name))

    @router.post('/admin/zs-cloud/files/upload')
    def admin_upload_zs_cloud_file(request: UploadCloudFileRequest):
        try:
            target = storage.resolve_cloud_file_target(request.filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if target.exists() and request.mode == 'fail':
            raise HTTPException(status_code=409, detail=f'File already exists: {target.name}')
        if target.exists():
            zs_backup_service.backup_file(target)
        try:
            saved = storage.upload_cloud_file(request.filename, request.text, request.mode)
        except FileExistsError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        zs_backup_service.backup_file(saved)
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Admin uploaded .zs file to cloud', {'path': str(saved), 'mode': request.mode})
        return {'ok': True, 'path': str(saved), 'files': storage.list_managed_zs_files()}

    @router.delete('/admin/zs-cloud/files')
    def admin_delete_zs_cloud_file(request: CloudFileRequest):
        try:
            file_path = storage.resolve_existing_zs_file(request.path)
            zs_backup_service.backup_file(file_path)
            deleted = storage.delete_zs_file(request.path)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Admin deleted .zs file', {'path': str(deleted)})
        return {'ok': True, 'path': str(deleted), 'files': storage.list_managed_zs_files()}

    @router.patch('/admin/zs-cloud/files/rename')
    def admin_rename_zs_cloud_file(request: RenameCloudFileRequest):
        try:
            old_path = storage.resolve_existing_zs_file(request.path)
            zs_backup_service.backup_file(old_path)
            new_path = storage.rename_zs_file(request.path, request.new_name)
            zs_backup_service.backup_file(new_path)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Admin renamed .zs file', {'old_path': request.path, 'new_path': str(new_path)})
        return {'ok': True, 'path': str(new_path), 'files': storage.list_managed_zs_files()}

    @router.get('/admin/mod-replacement/scan')
    def admin_mod_replacement_scan(modid: str):
        started_at = perf_counter()
        target_modid = modid.strip().lower()
        if not target_modid:
            raise HTTPException(status_code=400, detail='Mod ID must not be empty')
        
        found_items = set()
        for stored in storage._recipes.values():
            recipe = stored.recipe
            if recipe.output and recipe.output.modid.lower() == target_modid:
                found_items.add(recipe.output.raw)
            for row in recipe.matrix:
                for cell in row:
                    if cell.item and cell.item.modid.lower() == target_modid:
                        found_items.add(cell.item.raw)
                        
        resolved_items = []
        for raw in sorted(found_items):
            try:
                item_ref = parser.parse_item_ref(raw)
                res = resolver.resolve(item_ref)
                resolved_items.append({
                    'raw': raw,
                    'display_name': res.display_name,
                    'icon_url': res.icon_url,
                    'animated': res.animated,
                })
            except Exception:
                resolved_items.append({
                    'raw': raw,
                    'display_name': raw,
                    'icon_url': None,
                    'animated': False,
                })
        
        _log_api(log_service, 'GET', f'/api/admin/mod-replacement/scan', {'modid': modid}, '200', started_at)
        return {'ok': True, 'items': resolved_items}

    @router.post('/admin/mod-replacement/replace')
    def admin_mod_replacement_replace(request: ModReplacementRequest):
        started_at = perf_counter()
        target_modid = request.modid.strip().lower()
        replacements = request.replacements
        if not target_modid:
            raise HTTPException(status_code=400, detail='Mod ID must not be empty')
        if not replacements:
            raise HTTPException(status_code=400, detail='No replacements provided')
            
        for old, new in replacements.items():
            if not new or not new.strip():
                raise HTTPException(status_code=400, detail=f'Replacement item for {old} must not be empty')
            if not (new.startswith('<') and new.endswith('>')):
                raise HTTPException(status_code=400, detail=f'Invalid replacement item format: {new}')
                
        recipes_to_update = []
        for stored in storage._recipes.values():
            recipe = stored.recipe
            needs_update = False
            if recipe.output.raw in replacements:
                needs_update = True
            else:
                for row in recipe.matrix:
                    for cell in row:
                        if cell.item and cell.item.raw in replacements:
                            needs_update = True
                            break
                    if needs_update:
                        break
            if needs_update:
                recipes_to_update.append(stored)
                
        if not recipes_to_update:
            _log_api(log_service, 'POST', '/api/admin/mod-replacement/replace', request.model_dump(), '200', started_at, {'count': 0})
            return {'ok': True, 'count': 0, 'files': []}
            
        by_file: dict[str, list[StoredRecipe]] = {}
        for stored in recipes_to_update:
            by_file.setdefault(stored.file_path, []).append(stored)
            
        updated_files = []
        total_count = 0
        for file_path_str, stored_list in by_file.items():
            file_path = Path(file_path_str)
            if not file_path.is_file():
                continue
                
            zs_backup_service.backup_file(file_path)
            text = file_path.read_text(encoding='utf-8')
            sorted_stored = sorted(stored_list, key=lambda s: s.start_offset, reverse=True)
            
            for stored in sorted_stored:
                recipe = stored.recipe
                if recipe.output.raw in replacements:
                    new_raw = replacements[recipe.output.raw]
                    recipe.output = parser.parse_item_ref(new_raw)
                    
                for row in recipe.matrix:
                    for cell in row:
                        if cell.raw and cell.raw in replacements:
                            new_raw = replacements[cell.raw]
                            cell.raw = new_raw
                            cell.item = parser.parse_item_ref(new_raw)
                            
                rendered = service.render_recipe(recipe, recipe.remove_template)
                text = text[:stored.start_offset] + rendered + text[stored.end_offset:]
                total_count += 1
                
            file_path.write_text(text, encoding='utf-8')
            storage._rescan_file(file_path)
            updated_files.append(file_path_str)
            
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', f'Bulk mod replacement completed', {
            'modid': target_modid,
            'replacements_count': len(replacements),
            'recipes_updated': total_count,
            'files_updated': len(updated_files)
        })
        
        response_body = {'ok': True, 'count': total_count, 'files': updated_files}
        _log_api(log_service, 'POST', '/api/admin/mod-replacement/replace', request.model_dump(), '200', started_at, response_body)
        return response_body

    @router.get('/admin/zs-cloud/backups')
    def admin_list_zs_cloud_backups(request: Request):
        _require_root_admin(request)
        managed_paths = [Path(str(item['path'])) for item in storage.list_managed_zs_files()]
        zs_backup_service.backup_many(managed_paths)
        return {'backups': zs_backup_service.list_backups()}

    @router.get('/admin/zs-cloud/backups/{backup_id}/download')
    def admin_download_zs_cloud_backup(backup_id: str, request: Request):
        _require_root_admin(request)
        backup = zs_backup_service.read_backup(backup_id)
        if backup is None:
            raise HTTPException(status_code=404, detail='Backup file not found')
        filename, content = backup
        return Response(content=content, media_type='text/plain; charset=utf-8', headers=_attachment_headers(filename))

    @router.post('/parse')
    def parse_route(request: ParseRequest):
        started_at = perf_counter()
        log_service.log('API', 'INFO', 'API', 'POST /api/parse received', {'payload': {'text_length': len(request.text), 'preview': request.text[:200]}})
        try:
            parsed = service.parse_text(request.text)
        except Exception as exc:
            debug_service.record_parse(debug_service.build_parse_error(request.text, exc))
            log_service.log('BACKEND', 'ERROR', 'PARSE', 'Parse failed', {'error': str(exc), 'error_type': exc.__class__.__name__, 'raw_input': request.text[:500]})
            _log_api(log_service, 'POST', '/api/parse', {'text_length': len(request.text)}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if parsed.kind == 'item_query':
            _log_api(log_service, 'POST', '/api/parse', {'text_length': len(request.text)}, '200', started_at, {'kind': parsed.kind})
            return {'kind': parsed.kind, 'item': parsed.item.__dict__}
        recipe = _resolve_recipe_items(parsed.recipe, resolver, debug_service)
        debug_service.record_parse(debug_service.build_parse_diagnostic_for_recipe(request.text, recipe))
        log_service.log('RESOLVER', 'INFO', 'ICON', 'Icon lookup completed for parsed recipe', {
            'recipe_uid': recipe.recipe_uid,
            'output_raw': recipe.output.raw,
            'output_icon_url': recipe.output_resolution.get('icon_url') if recipe.output_resolution else None,
            'resolved_cells': sum(1 for row in recipe.matrix for cell in row if cell.resolution and cell.resolution.get('icon_url')),
        })
        log_service.log('BACKEND', 'INFO', 'PARSE', 'Recipe parsed', {
            'recipe_type': recipe.recipe_type,
            'output': recipe.output.raw,
            'grid': f'{recipe.grid_w}x{recipe.grid_h}',
            'parsed_cells': sum(1 for row in recipe.matrix for cell in row if cell.item is not None),
            'null_cells': sum(1 for row in recipe.matrix for cell in row if cell.raw is None),
            'warnings': list(recipe.diagnostics),
            'raw_input': request.text[:500],
        })
        response_body = {'kind': parsed.kind, 'recipe_uid': recipe.recipe_uid, 'output': recipe.output.raw}
        _log_api(log_service, 'POST', '/api/parse', {'text_length': len(request.text)}, '200', started_at, response_body)
        return {'kind': parsed.kind, 'recipe': serialize_recipe(recipe)}

    @router.post('/recipes/search')
    def search_route(request: SearchRequest):
        started_at = perf_counter()
        matches = [serialize_recipe(_resolve_recipe_items(recipe, resolver, debug_service)) for recipe in storage.search_by_output(request.output_item_raw)]
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe search completed', {'output_item_raw': request.output_item_raw, 'matches': len(matches)})
        _log_api(log_service, 'POST', '/api/recipes/search', {'output_item_raw': request.output_item_raw}, '200', started_at, {'matches': len(matches)})
        from app.services.server_recipe_lookup import lookup_server_output
        return {'matches': matches, **lookup_server_output(_current_context(),request.output_item_raw)}

    @router.post('/recipes/uses')
    def recipe_uses_route(request: IngredientSearchRequest):
        started_at = perf_counter()
        matches = [serialize_recipe(_resolve_recipe_items(recipe, resolver, debug_service)) for recipe in storage.search_by_ingredient(request.item_raw)]
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe uses search completed', {'item_raw': request.item_raw, 'matches': len(matches)})
        _log_api(log_service, 'POST', '/api/recipes/uses', {'item_raw': request.item_raw}, '200', started_at, {'matches': len(matches)})
        return {'matches': matches}

    @router.post('/recipes/search-batch')
    def search_batch_route(request: BatchSearchRequest):
        started_at = perf_counter()
        unique_raws = list(dict.fromkeys(raw.strip() for raw in request.output_item_raws if raw.strip()))
        matches = {raw: len(storage.search_by_output(raw)) for raw in unique_raws}
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe batch search completed', {'items': len(unique_raws), 'matched': sum(1 for count in matches.values() if count > 0)})
        _log_api(log_service, 'POST', '/api/recipes/search-batch', {'items': len(unique_raws)}, '200', started_at, {'matched': sum(1 for count in matches.values() if count > 0)})
        from app.services.server_recipe_lookup import lookup_server_output_counts
        return {'matches': matches, 'server_matches': lookup_server_output_counts(_current_context(),unique_raws)}

    @router.get('/recipes/browse')
    def browse_recipes(
        station: str = Query(default='all'),
        q: str = Query(default=''),
        mod_id: Optional[str] = Query(default=None),
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=50, ge=1, le=100),
    ):
        """Return a compact, read-only recipe catalog grouped by workbench."""
        started_at = perf_counter()
        station = station.strip().lower() or 'all'
        if station not in BROWSE_STATIONS:
            raise HTTPException(status_code=400, detail=f'Unknown station: {station}')
        query = q.strip()
        # Direct route tests may call the endpoint function without FastAPI
        # resolving Query defaults first.  Keep that usage equivalent to an
        # omitted HTTP parameter.
        raw_mod_id = mod_id if isinstance(mod_id, str) else getattr(mod_id, 'default', None)
        requested_mod_id = (raw_mod_id or '').strip().casefold()
        all_recipes = storage.list_recipes()
        catalog_indexes = _build_recipe_catalog_indexes(list(getattr(item_catalog_service, 'entries', []) or []))
        catalog_entries = {
            recipe.recipe_uid: _catalog_entry_for_recipe(recipe, parser, catalog_indexes)
            for recipe in all_recipes
        }
        recipes = [
            recipe for recipe in all_recipes
            if _recipe_matches_query(recipe, query, catalog_entries.get(recipe.recipe_uid))
        ]
        recipes.sort(key=lambda recipe: (
            (recipe.source.path or '').casefold(),
            recipe.source.start_offset if recipe.source.start_offset is not None else -1,
            recipe.recipe_uid,
        ))
        # Mod options are scoped to the currently selected station and search
        # query, but are computed before the chosen mod filter is applied.
        station_recipes = [recipe for recipe in recipes if _recipe_matches_station(recipe, station)]
        mod_counts: dict[str, int] = {}
        for recipe in station_recipes:
            output_mod_id = _recipe_output_mod_id(recipe)
            if output_mod_id:
                mod_counts[output_mod_id] = mod_counts.get(output_mod_id, 0) + 1
        mod_counts = dict(sorted(mod_counts.items()))
        if requested_mod_id:
            recipes = [recipe for recipe in recipes if _recipe_output_mod_id(recipe) == requested_mod_id]
        category_counts = {
            category: sum(1 for recipe in recipes if _recipe_matches_station(recipe, category))
            for category in BROWSE_STATIONS
        }
        filtered = [recipe for recipe in recipes if _recipe_matches_station(recipe, station)]
        total = len(filtered)
        start = (page - 1) * page_size
        items = [
            _compact_recipe(recipe, station, catalog_entries.get(recipe.recipe_uid))
            for recipe in filtered[start:start + page_size]
        ]
        response_body = {
            'items': items,
            'station': station,
            'q': query,
            'mod_id': requested_mod_id,
            'page': page,
            'page_size': page_size,
            'total': total,
            'pages': (total + page_size - 1) // page_size,
            'category_counts': category_counts,
            'mod_counts': mod_counts,
        }
        _log_api(log_service, 'GET', '/api/recipes/browse', {'station': station, 'q': query, 'mod_id': requested_mod_id, 'page': page, 'page_size': page_size}, '200', started_at, {'total': total})
        return response_body

    @router.get('/recipes/{recipe_uid}')
    def get_recipe(recipe_uid: str):
        started_at = perf_counter()
        try:
            recipe = serialize_recipe(_resolve_recipe_items(storage.get_recipe(recipe_uid), resolver, debug_service))
            _log_api(log_service, 'GET', f'/api/recipes/{recipe_uid}', {}, '200', started_at, {'recipe_uid': recipe_uid})
            return recipe
        except KeyError as exc:
            _log_api(log_service, 'GET', f'/api/recipes/{recipe_uid}', {}, '404', started_at, {'detail': 'Recipe not found'}, level='ERROR')
            raise HTTPException(status_code=404, detail='Recipe not found') from exc

    @router.put('/recipes/{recipe_uid}')
    def update_recipe(recipe_uid: str, request: UpdateRecipeRequest, http_request: Request = None):
        started_at = perf_counter()
        try:
            existing = storage.get_recipe(recipe_uid)
        except KeyError as exc:
            _log_api(log_service, 'PUT', f'/api/recipes/{recipe_uid}', {'output_raw': request.output_raw}, '404', started_at, {'detail': 'Recipe not found'}, level='ERROR')
            raise HTTPException(status_code=404, detail='Recipe not found') from exc
        if existing.recipe_type == 'cubixcraft_shaped' or request.recipe_type == 'cubixcraft_shaped':
            _reject_active_cubix_variant_edit(http_request, existing.source.path, 'cubixcraft_shaped')
        remove_template = getattr(request, 'remove_template', None)
        try:
            recipe = service.update_recipe(existing, request.output_raw, request.matrix, request.name, request.binding_mode, request.recipe_type, remove_template, request.cube_parameter, request.cube_rotatable, request.recipe_group, getattr(request, 'output_amount', None), getattr(request, 'preferred', None))
        except ValueError as exc:
            _log_api(log_service, 'PUT', f'/api/recipes/{recipe_uid}', {'output_raw': request.output_raw}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        try:
            rendered = service.render_recipe(recipe, remove_template)
        except ValueError as exc:
            _log_api(log_service, 'PUT', f'/api/recipes/{recipe_uid}', {'output_raw': request.output_raw}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        try:
            updated = storage.save_existing(recipe_uid, rendered)
        except KeyError as exc:
            _log_api(log_service, 'PUT', f'/api/recipes/{recipe_uid}', {'output_raw': request.output_raw}, '404', started_at, {'detail': 'Recipe not found'}, level='ERROR')
            raise HTTPException(status_code=404, detail='Recipe not found') from exc
        if updated.source.path:
            zs_backup_service.backup_file(Path(updated.source.path))
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe updated', {'recipe_uid': recipe_uid, 'output_raw': request.output_raw, 'matrix_rows': len(request.matrix)})
        response_body = {'ok': True, 'updatedRecipe': serialize_recipe(_resolve_recipe_items(updated, resolver, debug_service))}
        _log_api(log_service, 'PUT', f'/api/recipes/{recipe_uid}', {'output_raw': request.output_raw}, '200', started_at, {'recipe_uid': recipe_uid})
        return response_body

    @router.post('/recipes/create')
    def create_recipe(request: CreateRecipeRequest):
        started_at = perf_counter()
        try:
            recipe = service.create_recipe(request.templateType, request.output, request.grid, request.bindingMode, request.cube_parameter, request.cube_rotatable, request.recipe_group, request.output_amount, request.preferred)
        except ValueError as exc:
            _log_api(log_service, 'POST', '/api/recipes/create', {'templateType': request.templateType, 'grid': request.grid}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe template created', {'template_type': request.templateType, 'output': request.output, 'grid': request.grid})
        _log_api(log_service, 'POST', '/api/recipes/create', {'templateType': request.templateType, 'grid': request.grid}, '200', started_at, {'recipe_uid': recipe.recipe_uid})
        return serialize_recipe(_resolve_recipe_items(recipe, resolver, debug_service))

    @router.get('/zs/files')
    def list_zs_files():
        started_at = perf_counter()
        files = storage.list_files()
        _log_api(log_service, 'GET', '/api/zs/files', {}, '200', started_at, {'files': len(files)})
        return {'files': files}

    @router.post('/zs/files/create')
    def create_zs_file(request: CreateFileRequest):
        started_at = perf_counter()
        try:
            path = storage.create_file(request.path)
        except ValueError as exc:
            _log_api(log_service, 'POST', '/api/zs/files/create', {'path': request.path}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        zs_backup_service.backup_file(Path(path))
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Created .zs file', {'path': path})
        _log_api(log_service, 'POST', '/api/zs/files/create', {'path': request.path}, '200', started_at, {'path': path})
        return {'ok': True, 'path': path}

    @router.post('/recipes/save-as')
    def save_as(request: SaveAsRequest, http_request: Request = None):
        started_at = perf_counter()
        try:
            _reject_active_cubix_variant_edit(http_request, request.target_path)
            recipe = storage.get_recipe(request.recipe_uid)
            remove_template = getattr(request, 'remove_template', None)
            recipe = service.update_recipe(recipe, request.output_raw, request.matrix, request.name, request.binding_mode, request.recipe_type, remove_template, request.cube_parameter, request.cube_rotatable, request.recipe_group, getattr(request, 'output_amount', None), getattr(request, 'preferred', None))
        except KeyError:
            try:
                recipe = service.create_recipe(request.recipe_type, request.output_raw, len(request.matrix), request.binding_mode, request.cube_parameter, request.cube_rotatable, request.recipe_group, getattr(request, 'output_amount', None), getattr(request, 'preferred', False))
                recipe.recipe_uid = request.recipe_uid
                remove_template = getattr(request, 'remove_template', None)
                recipe = service.update_recipe(recipe, request.output_raw, request.matrix, request.name, request.binding_mode, request.recipe_type, remove_template, request.cube_parameter, request.cube_rotatable, request.recipe_group, getattr(request, 'output_amount', None), getattr(request, 'preferred', None))
            except ValueError as exc:
                _log_api(log_service, 'POST', '/api/recipes/save-as', {'target_path': request.target_path}, '400', started_at, {'detail': str(exc)}, level='ERROR')
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ValueError as exc:
            _log_api(log_service, 'POST', '/api/recipes/save-as', {'target_path': request.target_path}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        try:
            new_uid = storage.save_as(service.render_recipe(recipe, remove_template), request.target_path)
        except ValueError as exc:
            _log_api(log_service, 'POST', '/api/recipes/save-as', {'target_path': request.target_path}, '400', started_at, {'detail': str(exc)}, level='ERROR')
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        saved_recipe = storage.get_recipe(new_uid)
        if saved_recipe.source.path:
            zs_backup_service.backup_file(Path(saved_recipe.source.path))
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe saved as', {'recipe_uid': request.recipe_uid, 'new_uid': new_uid, 'target_path': request.target_path})
        response = {'ok': True, 'new_uid': new_uid, 'recipe': serialize_recipe(_resolve_recipe_items(saved_recipe, resolver, debug_service))}
        _log_api(log_service, 'POST', '/api/recipes/save-as', {'target_path': request.target_path}, '200', started_at, {'new_uid': new_uid})
        return response

    @router.post('/index/scan')
    def index_scan(request: IndexScanRequest):
        started_at = perf_counter()
        paths = request.paths or config_service.build_index_paths(config_service.load())
        asset_index.reset()
        scan_id = asset_index.scan_paths(paths)
        debug_service.record_asset_scan(asset_index.last_scan_report)
        _log_api(log_service, 'POST', '/api/index/scan', {'paths': paths}, '200', started_at, {'scan_id': scan_id})
        return {'scan_id': scan_id, 'paths': paths}

    @router.get('/index/status/{scan_id}')
    def index_status(scan_id: str):
        started_at = perf_counter()
        status = asset_index.scan_status.get(scan_id)
        if status is None:
            _log_api(log_service, 'GET', f'/api/index/status/{scan_id}', {}, '404', started_at, {'detail': 'Unknown scan id'}, level='ERROR')
            raise HTTPException(status_code=404, detail='Unknown scan id')
        _log_api(log_service, 'GET', f'/api/index/status/{scan_id}', {}, '200', started_at, {'progress': status.get('progress')})
        return status

    @router.post('/items/resolve')
    def resolve_item(request: ResolveRequest):
        started_at = perf_counter()
        item = parser.parse_item_ref(request.item_raw)
        result = resolver.resolve(item, request.settings)
        debug_service.record_resolver(item.raw, item.base_key, result, resolver.last_resolution_details.get(item.raw))
        log_service.log('RESOLVER', 'INFO', 'ICON', 'Icon lookup requested', {'raw_item_id': item.raw, 'icon_asset_id': result.icon_asset_id, 'strategy': result.strategy})
        if result.icon_asset_id is None:
            log_service.log('BACKEND', 'WARN', 'ICON', 'Resolver returned no icon', {'raw_item_id': item.raw, 'checked': resolver.last_resolution_details.get(item.raw)})
        _log_api(log_service, 'POST', '/api/items/resolve', {'item_raw': request.item_raw}, '200', started_at, {'strategy': result.strategy, 'icon_asset_id': result.icon_asset_id})
        return result.__dict__

    @router.get('/items/custom')
    def list_custom_items(request: Request):
        user = request.state.auth_user
        return {'items': custom_item_service.list_for_user(user['email'])}

    @router.post('/items/custom')
    def save_custom_item(request: Request, payload: CustomItemRequest):
        user = request.state.auth_user
        is_global = payload.scope == 'global'
        if is_global and not user_has_permission(user, 'settings:manage'):
            raise HTTPException(status_code=403, detail='Only admins can save global custom items')
        try:
            saved = custom_item_service.save_for_user(payload.model_dump(), user['email'], is_global)
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return {'ok': True, 'item': saved}

    @router.delete('/items/custom/{item_id}')
    def delete_custom_item(item_id: int, request: Request):
        user = request.state.auth_user
        can_delete_global = user_has_permission(user, 'settings:manage')
        try:
            custom_item_service.delete_for_user(item_id, user['email'], can_delete_global)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail='Custom item not found') from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return {'ok': True}

    @router.get('/recipe-drafts/templates')
    def list_recipe_draft_templates(request: Request, include_archived: bool=False):
        user = request.state.auth_user
        can_view_all = user_has_permission(user, 'templates:view-all') or user_has_permission(user,'templates:edit')
        return {'templates': recipe_draft_store.list_for_user(user['email'], can_view_all, include_archived=include_archived)}

    @router.post('/recipe-drafts/templates')
    def create_recipe_draft_template(request: Request, payload: RecipeDraftTemplateRequest):
        user = request.state.auth_user
        try:
            template = recipe_draft_store.create_for_user(payload.model_dump(), user['email'], origin='manual')
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Recipe draft template saved', {'draft_id': template['id'], 'output_raw': template['outputRaw'], 'created_by': user['email']})
        return {'ok': True, 'template': template}

    def _visible_drafts(user):
        can_view_all=user_has_permission(user,'templates:view-all') or user_has_permission(user, 'templates:edit')
        return {r['id']:r for r in recipe_draft_store.list_for_user(user['email'],can_view_all,strict=True)}

    @router.get('/recipe-drafts/templates/{draft_id}/alternatives')
    def get_draft_alternatives(draft_id: str,request: Request):
        from app.services.draft_alternatives import alternatives
        from app.auth.permissions import normalize_email
        user=request.state.auth_user
        try:
            draft=_visible_drafts(user)[draft_id]
            return {**alternatives(_current_context(),draft),'can_edit':normalize_email(draft['createdByEmail'])==normalize_email(user['email'])}
        except KeyError as exc:raise HTTPException(404,'Draft template not found') from exc
        except ValueError as exc:raise HTTPException(409,str(exc)) from exc

    @router.patch('/recipe-drafts/templates/{draft_id}/alternatives')
    def patch_draft_alternatives(draft_id: str,request: Request,payload: DraftAlternativeChoicesRequest):
        from app.services.draft_alternatives import alternatives,validate_choices
        user=request.state.auth_user;context=_current_context()
        try:
            if draft_id not in _visible_drafts(user):raise KeyError('Draft template not found')
            draft=recipe_draft_store.set_alternative_exclusions(draft_id,user['email'],payload.expected_updated_at,
                payload.excluded_ids,lambda d,ids:validate_choices(context,d,ids))
            return {'template':draft,'alternatives':{**alternatives(context,draft),'can_edit':True}}
        except KeyError as exc:raise HTTPException(404,'Draft template not found') from exc
        except PermissionError as exc:raise HTTPException(403,str(exc)) from exc
        except ValueError as exc:raise HTTPException(409,str(exc)) from exc

    @router.post('/recipe-drafts/templates/export')
    def export_draft_templates(request: Request,payload: DraftBatchExportRequest):
        from app.services.draft_alternatives import export_drafts
        try:
            visible=_visible_drafts(request.state.auth_user)
            drafts=[]
            for ref in payload.drafts:
                draft=visible[ref.id]
                if draft['updatedAt']!=ref.expected_updated_at:
                    raise ValueError('Шаблон изменился. Обновите список черновиков перед экспортом.')
                drafts.append(draft)
            return export_drafts(_current_context(),drafts)
        except KeyError as exc:raise HTTPException(404,'Draft template not found') from exc
        except ValueError as exc:raise HTTPException(409,str(exc)) from exc

    @router.delete('/recipe-drafts/templates/{draft_id}')
    def delete_recipe_draft_template(draft_id: str, request: Request):
        user = request.state.auth_user
        can_delete_all = user_has_permission(user, 'templates:edit')
        try:
            recipe_draft_store.delete_for_user(draft_id, user['email'], can_delete_all)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail='Draft template not found') from exc
        except PermissionError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        return {'ok': True}

    @router.get('/recipe-drafts/preferences')
    def get_recipe_draft_preferences(request: Request):
        user = request.state.auth_user
        return recipe_draft_preferences_store.get_for_user(user['email'])

    @router.put('/recipe-drafts/preferences')
    def update_recipe_draft_preferences(request: Request, payload: RecipeDraftPreferencesRequest):
        user = request.state.auth_user
        try:
            preferences = recipe_draft_preferences_store.save_for_user(user['email'], payload.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return {'ok': True, **preferences}

    @router.get('/itempanel/catalog')
    def itempanel_catalog():
        return item_catalog_service.to_api()

    @router.get('/itempanel/catalog/version')
    def itempanel_catalog_version():
        return {'fingerprint': item_catalog_service.current_fingerprint()}

    @router.get('/fast-itempanel/page')
    def fast_itempanel_page(
        page: int = 1,
        limit: int = 48,
        q: str = '',
    ):
        if page < 1:
            raise HTTPException(status_code=422, detail='page must be at least 1')
        if limit < 1 or limit > 96:
            raise HTTPException(status_code=422, detail='limit must be between 1 and 96')

        context = _current_context()
        entries = sorted(
            context.itempanel_icon_catalog.entries_by_key.values(),
            key=lambda entry: (
                entry.item_key.casefold(),
                -1 if entry.meta is None else entry.meta,
                entry.display_name.casefold(),
                entry.icon_file.casefold(),
            ),
        )
        all_filenames = [entry.icon_file for entry in entries]
        query = q.strip().casefold()
        if query:
            entries = [
                entry for entry in entries
                if query in entry.item_key.casefold() or query in entry.display_name.casefold()
            ]

        filenames = [entry.icon_file for entry in entries]
        context.shared_image_store.sync_server_icons(
            context.server_id,
            context.active_itempanel_icons_dir(),
            all_filenames,
        )
        assets = context.shared_image_store.get_assets(context.server_id, filenames)

        start = (page - 1) * limit
        items = []
        for entry in entries[start:start + limit]:
            item = {
                'raw': build_item_raw(entry.item_key, entry.meta or 0),
                'item_key': entry.item_key,
                'meta': entry.meta,
                'display_name': entry.display_name,
                'icon': assets.get(entry.icon_file),
            }
            items.append(item)

        return {
            'total': len(entries),
            'page': page,
            'limit': limit,
            'source': 'shared-image-db',
            'items': items,
        }

    @router.get('/itempanel/atlas')
    def itempanel_atlas_manifest():
        return itempanel_icon_catalog.get_atlas_manifest()

    @router.get('/itempanel/atlas.png')
    def itempanel_atlas_png():
        content = itempanel_icon_catalog.read_atlas_png()
        if content is None:
            raise HTTPException(status_code=404, detail='Itempanel atlas is not available')
        return Response(content=content, media_type='image/png')

    @router.get('/settings/project')
    def get_project_settings():
        current = config_service.load()
        debug_service.update_config(current, used_recipe_paths=config_service.build_recipe_scan_paths(current), used_asset_paths=config_service.build_index_paths(current))
        return config_service.as_api_dict(current)

    @router.put('/settings/project')
    def update_project_settings(request: ProjectSettingsRequest):
        started_at = perf_counter()
        updated = config_service.update(request.model_dump())
        log_service.set_verbose(updated.verbose_debug_logging)
        storage.scripts_dir = Path(updated.scripts_dir)
        storage.scan(extra_paths=config_service.build_extra_recipe_scan_paths(updated))
        _current_context().refresh_itempanel_sources(updated.scripts_dir)
        itempanel_icon_catalog.scan()
        item_catalog_service.scan()
        atlas_revision_service.start_build()
        asset_index.reset()
        index_paths = config_service.build_index_paths(updated)
        if index_paths and not _has_itempanel_icon_catalog(itempanel_icon_catalog):
            asset_index.scan_paths(index_paths)
        debug_service.update_config(updated, used_recipe_paths=config_service.build_recipe_scan_paths(updated), used_asset_paths=index_paths)
        debug_service.record_recipe_scan(storage.last_scan_report)
        debug_service.record_asset_scan(asset_index.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'CONFIG', 'Project settings updated', {'scripts_dir': updated.scripts_dir, 'mods_dir': updated.mods_dir, 'assets_dir': updated.assets_dir, 'verbose_debug_logging': updated.verbose_debug_logging})
        response = config_service.as_api_dict(updated)
        _log_api(log_service, 'PUT', '/api/settings/project', request.model_dump(), '200', started_at, {'verbose_debug_logging': updated.verbose_debug_logging})
        return response

    @router.put('/settings/project/ui')
    def update_project_ui_preferences(request: UiPreferencesRequest):
        started_at = perf_counter()
        updated = config_service.update_ui_preferences(request.model_dump())
        debug_service.update_config(updated, used_recipe_paths=config_service.build_recipe_scan_paths(updated), used_asset_paths=config_service.build_index_paths(updated))
        response = config_service.as_api_dict(updated)
        _log_api(log_service, 'PUT', '/api/settings/project/ui', {'ui_preferences': request.model_dump()}, '200', started_at, {'language': updated.ui_preferences.language, 'layout_items': len(updated.ui_preferences.panel_layout)})
        return response

    @router.post('/debug/recipes/rescan')
    def rescan_recipes():
        current = config_service.load()
        storage.scripts_dir = Path(current.scripts_dir)
        storage.scan(extra_paths=current.extra_recipe_sources)
        debug_service.update_config(current, used_recipe_paths=config_service.build_recipe_scan_paths(current), used_asset_paths=config_service.build_index_paths(current))
        debug_service.record_recipe_scan(storage.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'RECIPES', 'Manual recipe rescan triggered', {'paths': storage.last_scan_report.get('active_paths', [])})
        return storage.last_scan_report

    @router.post('/debug/assets/rescan')
    def rescan_assets():
        current = config_service.load()
        paths = config_service.build_index_paths(current)
        asset_index.reset()
        if paths:
            asset_index.scan_paths(paths)
        debug_service.update_config(current, used_recipe_paths=config_service.build_recipe_scan_paths(current), used_asset_paths=paths)
        debug_service.record_asset_scan(asset_index.last_scan_report)
        log_service.log('BACKEND', 'INFO', 'ASSETS', 'Manual asset rescan triggered', {'paths': paths})
        return asset_index.last_scan_report

    @router.get('/debug/config')
    def debug_config():
        current = config_service.load()
        debug_service.update_config(current, used_recipe_paths=config_service.build_recipe_scan_paths(current), used_asset_paths=config_service.build_index_paths(current))
        return debug_service.snapshot()['config']

    @router.get('/debug/recipes')
    def debug_recipes():
        return debug_service.snapshot()['recipe_scan']

    @router.get('/debug/assets')
    def debug_assets():
        return debug_service.snapshot()['asset_scan']

    @router.get('/debug/resolver')
    def debug_resolver():
        return debug_service.snapshot()['resolver']

    @router.get('/debug/parse')
    def debug_parse():
        return debug_service.snapshot()['parse']

    @router.post('/debug/clear')
    def debug_clear():
        debug_service.clear()
        return {'ok': True}

    @router.post('/debug/log')
    def ingest_debug_log(request: DebugLogEventRequest):
        event = log_service.ingest(request.model_dump())
        return {'ok': True, 'event': event}

    @router.get('/debug/log')
    def debug_log(source: str = 'All', level: str = 'All', since_id: int = 0, limit: int = 100, include_details: bool = False, include_text: bool = False):
        safe_since_id = max(0, since_id)
        safe_limit = min(max(0, limit), 1000)
        query = log_service.query_events(source=source, level=level, since_id=safe_since_id, limit=safe_limit, include_details=include_details)
        events = query['events']
        response = {
            'events': events,
            'verbose': log_service.verbose,
            'nextSinceId': query['next_since_id'],
            'hasMore': query['has_more'],
            'diagnostics': query['diagnostics'],
        }
        if include_text:
            response['exportText'] = log_service.export_text(events)
        return response

    @router.post('/debug/log/clear')
    def debug_log_clear():
        log_service.clear()
        return {'ok': True}

    @router.get('/debug/log/export')
    def debug_log_export(source: str = 'All', level: str = 'All'):
        events = log_service.list_events(source=source, level=level, limit=0, include_details=True)
        return PlainTextResponse(log_service.export_text(events))

    @router.get('/debug/summary')
    def debug_summary():
        snapshot = debug_service.snapshot()
        snapshot['unified_log'] = {'size': len(log_service.list_events(limit=0)), 'verbose': log_service.verbose}
        return snapshot

    @router.get('/icons/{icon_asset_id:path}')
    def icon_proxy(icon_asset_id: str):
        icon_asset_id = unquote(icon_asset_id)
        itempanel_content = itempanel_icon_catalog.read_icon(icon_asset_id)
        if itempanel_content is not None:
            return Response(content=itempanel_content, media_type='image/png')
        candidate = asset_index.icon_assets.get(icon_asset_id)
        if candidate is None:
            parsed = asset_index.parse_asset_id(icon_asset_id)
            if parsed is not None:
                source, rel_path = parsed
                for entries in asset_index.icons.values():
                    found = next((entry for entry in entries if entry.get('source_type') == source and entry.get('path') == rel_path), None)
                    if found is not None:
                        candidate = found
                        break
        if candidate is None:
            raise HTTPException(status_code=404, detail='Icon asset not found')

        locator = candidate.get('locator') or {}
        content: Optional[bytes] = None
        try:
            if locator.get('kind') == 'file':
                file_path = Path(str(locator.get('file_path', '')))
                if file_path.is_file():
                    content = file_path.read_bytes()
            elif locator.get('kind') == 'archive_entry':
                archive_path = Path(str(locator.get('archive_path', '')))
                entry_path = str(locator.get('entry_path', ''))
                if archive_path.is_file() and entry_path:
                    with ZipFile(archive_path) as archive:
                        content = archive.read(entry_path)
        except Exception as exc:
            log_service.log('BACKEND', 'ERROR', 'ICON', 'Icon binary read failed', {'icon_asset_id': icon_asset_id, 'error': str(exc), 'error_type': exc.__class__.__name__})
            raise HTTPException(status_code=500, detail='Icon binary read failed') from exc
        if content is None:
            raise HTTPException(status_code=404, detail='Icon binary is unavailable for this asset')
        return Response(content=content, media_type='image/png')

    session_secret = os.environ.get('AUTH_SESSION_SECRET', '').strip()
    if not session_secret:
        auth_service.configuration_error = auth_service.configuration_error or 'AUTH_SESSION_SECRET is required for authentication'

    app = FastAPI(title='CubixRecipes API')
    cors_origins = _cors_origins()

    @app.middleware('http')
    async def set_active_request(request: Request, call_next):
        token = active_request.set(request)
        try:
            return await call_next(request)
        finally:
            active_request.reset(token)

    from app.api.staff_telegram import SERVICE_PATHS as TELEGRAM_SERVICE_PATHS, make_staff_telegram_router

    @app.middleware('http')
    async def require_authenticated_api(request: Request, call_next):
        path = request.url.path
        if request.method.upper() == 'OPTIONS':
            return await call_next(request)
        # Exact MCP transport path authenticates its own revocable bearer key.
        # Exact Telegram machine paths authenticate via the dedicated bridge
        # secret and explicit activation gate. Browser link/migration/preview
        # routes deliberately do not bypass the normal authenticated API.
        if path == '/api/mcp' or path in TELEGRAM_SERVICE_PATHS or not path.startswith('/api') or _is_public_api_path(path):
            return await call_next(request)
        if not auth_service.is_configured:
            # Cold starts can recover even when the first client retries a
            # protected endpoint, without first visiting /auth/me.
            await run_in_threadpool(auth_service.ensure_connected)
            if not auth_service.is_configured:
                return _auth_unavailable()
        try:
            user, reason, renewed = await run_in_threadpool(_browser_user, request, renew=True)
        except Exception:
            return _auth_unavailable(transient_lookup=True)
        if user is None:
            return JSONResponse({'detail':'Authentication required', 'session_status':reason}, status_code=401,
                                headers={'Cache-Control':'no-store'})
        user_payload = user.as_dict()
        admission=await run_in_threadpool(access_control_store.decision,user_payload)
        if path == '/api/auth/identity' and request.method=='POST' and (admission['mode']=='manual' or admission['allowed']):
            request.state.auth_user=user_payload
            return await call_next(request)
        if not admission['allowed']:
            if admission['mode']=='google_sheet':
                from app.auth.google_admission import DENIED_MSG,UNAVAILABLE_MSG
                text=UNAVAILABLE_MSG if admission['reason']=='personnel_sheet_unavailable' else DENIED_MSG
                return JSONResponse({'detail':text,'admission_mode':'google_sheet','access_denied_reason':admission['reason']},status_code=403,headers={'Cache-Control':'no-store'})
            return JSONResponse({'detail': 'Account is not whitelisted', 'whitelist_enabled': True}, status_code=403)
        # Resolve the selected target before authorizing an opt-in account. Never
        # use its legacy/global role or a permission union across server contexts.
        ids=[s['id'] for s in server_manager.servers]
        selected_id=request.headers.get('X-Server-Id') or request.query_params.get('server') or request.query_params.get('server_id') or (ids[0] if ids else None)
        if user_payload.get('access_mode') not in (None,'legacy'):
            if selected_id not in ids and not path.startswith('/api/servers'):
                return JSONResponse({'detail':'Configured server not found'},status_code=404)
            from app.auth.hybrid_access import resolve_user
            user_payload=await run_in_threadpool(lambda:resolve_user(auth_service,admin_data_dir,user_payload,selected_id if selected_id in ids else None,server_ids=ids))
            # Legacy Item Intelligence uses global DB record IDs and unscoped
            # archive queries, unlike selected-server ResourceCatalog. Explicit
            # global grants are required rather than pretending it is isolated.
            if path.startswith('/api/item-intelligence'):
                if not user_has_permission(user_payload,'archive:intelligence:read') or (request.method!='GET' and not user_has_permission(user_payload,'archive:intelligence:edit')):
                    return JSONResponse({'detail':'Forbidden','permission':'archive:intelligence:read' if request.method=='GET' else 'archive:intelligence:edit'},status_code=403)
        permission = permission_for_request(request.method, path)
        tab = required_tab(path,permission)
        proposal_read = (request.method=='GET' and path.startswith('/api/recipe-drafts/templates') and user_has_permission(user_payload,'templates:create') and user_has_permission(user_payload,'tab:editor'))
        if (not user_has_permission(user_payload, permission) and not proposal_read) or (tab and not user_has_permission(user_payload,tab)):
            return JSONResponse({'detail': 'Forbidden', 'permission': permission}, status_code=403)
        request.state.auth_user = user_payload

        # Extract X-Server-Id header or query params and bind the appropriate server context
        if not path.startswith('/api/servers') and path not in {'/api/nicks','/api/nicks/settings','/api/nicks/export.txt'}:
            server_id = selected_id
            if not server_id:
                if server_manager.servers:
                    server_id = server_manager.servers[0]["id"]
                else:
                    return JSONResponse({'detail': 'Server ID is required'}, status_code=400)
            
            context = server_manager.get_context(server_id)
            if not context:
                return JSONResponse({'detail': f'Server {server_id} not found'}, status_code=404)
            request.state.server_context = context
            _update_verbose_logging_status()

        response = await call_next(request)
        if _via_frontend(request) and browser_auth.COOKIE in request.cookies:
            response.headers.add_vary_header('Cookie')
        if renewed:
            browser_auth.set_cookie(response, request.cookies[browser_auth.COOKIE])
        return response


    if session_secret:
        try:
            from starlette.middleware.sessions import SessionMiddleware
        except Exception as exc:
            auth_service.configuration_error = f'itsdangerous is required for session cookies: {exc}'
            SessionMiddleware = None  # type: ignore[assignment]
        app_public_url = os.environ.get('APP_PUBLIC_URL', '').strip().lower()
        cookie_secure = os.environ.get('AUTH_COOKIE_SECURE', '').strip().lower()
        same_site = _cookie_same_site()
        https_only = (
            same_site == 'none'
            or cookie_secure in {'1', 'true', 'yes', 'on'}
            or (not cookie_secure and app_public_url.startswith('https://'))
        )
        if SessionMiddleware is not None:
            app.add_middleware(SessionMiddleware, secret_key=session_secret, same_site=same_site, https_only=https_only)

    @app.middleware('http')
    async def frontend_cookie_boundary(request: Request, call_next):
        front = configured_trial_origins()
        via_front = front and request.headers.get(front_login.PROXY_HEADER) == front.frontend
        if via_front and request.method.upper() not in {'GET','HEAD','OPTIONS'}:
            origin = request.headers.get('origin')
            if origin and origin != front.frontend:
                return JSONResponse({'detail':'Cross-origin request rejected'},status_code=403)
        response = await call_next(request)
        if request.url.path in {'/api/auth/google/start','/api/auth/google/recover','/api/auth/google/callback','/api/auth/google/finish'}:
            response.headers['Cache-Control']='no-store'
            response.headers['Referrer-Policy']='no-referrer'
        if via_front:
            # Browser receives the response from the frontend origin, not the
            # backend host. Preserve HttpOnly/Secure/path and change only SameSite.
            for index,(name,value) in enumerate(response.raw_headers):
                if name.lower()==b'set-cookie' and value.lower().startswith(b'session='):
                    if re.search(rb'(?i);\s*samesite=[^;]*',value):
                        value=re.sub(rb'(?i);\s*samesite=[^;]*',b'; SameSite=lax',value)
                    else:
                        value+=b'; SameSite=lax'
                    if not re.search(rb'(?i);\s*secure(?:;|$)',value):
                        value+=b'; Secure'
                    response.raw_headers[index]=(name,value)
        return response

    if cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=cors_origins,
            allow_credentials=True,
            allow_methods=['*'],
            allow_headers=['*'],
            expose_headers=['Content-Disposition'],
        )

    @router.get('/servers')
    def list_servers(request: Request):
        return {'servers': server_manager.servers}

    @router.post('/servers')
    def create_server(request: Request, payload: dict):
        _require_root_admin(request)
        name = payload.get('name', '').strip()
        if not name:
            raise HTTPException(status_code=400, detail='Server name must not be empty')
        
        # Clean name to safe server ID (slug)
        import re
        server_id = re.sub(r'[^a-zA-Z0-9_-]', '', name.lower())
        if not server_id:
            server_id = 'server_' + str(int(perf_counter()))
            
        if any(s['id'] == server_id for s in server_manager.servers):
            raise HTTPException(status_code=400, detail=f'Server with ID {server_id} already exists')
            
        try:
            server_manager.create_server(server_id, name)
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc))
        return {'ok': True, 'servers': server_manager.servers}

    @router.put('/servers/{server_id}')
    def rename_server(server_id: str, request: Request, payload: dict):
        _require_root_admin(request)
        name = payload.get('name', '').strip()
        if not name:
            raise HTTPException(status_code=400, detail='Server name must not be empty')
        try:
            server_manager.rename_server(server_id, name)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc))
        return {'ok': True, 'servers': server_manager.servers}

    @router.delete('/servers/{server_id}')
    def delete_server(server_id: str, request: Request):
        _require_root_admin(request)
        if server_id == 'hitech':
            raise HTTPException(status_code=400, detail='Cannot delete default HiTech server')
        try:
            server_manager.delete_server(server_id)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=500, detail=str(exc))
        return {'ok': True, 'servers': server_manager.servers}

    @app.get('/health')
    def health_check():
        return {'ok': True}

    app.include_router(router)
    from app.api.draft_organization import router as draft_organization_router
    app.include_router(draft_organization_router)
    from app.api.nei3d import make_nei3d_router
    app.include_router(make_nei3d_router())
    from app.api.machines import router as machines_router
    app.include_router(machines_router)
    from app.api.nicks import make_nicks_router
    app.include_router(make_nicks_router(auth_service))
    from app.api.staff_bindings import make_staff_binding_router
    app.include_router(make_staff_binding_router(auth_service))
    app.state.staff_verified_identities = auth_service.verified_staff_identities
    from app.api.account_access import make_account_access_router
    app.include_router(make_account_access_router(auth_service,server_manager,admin_data_dir,access_control_store))
    app.include_router(make_staff_telegram_router(auth_service,access_control_store,Path(admin_data_dir),verified_lookup=auth_service.verified_staff_identities))
    app.include_router(make_first_party_app_router(_public_request_origin))
    from app.mcp.router import make_mcp_router
    app.include_router(make_mcp_router(server_manager, auth_service, access_control_store, admin_data_dir,
        serialize_recipe, _recipe_browse_station, cors_origins))
    return app

