from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.auth.permissions import role_has_permission
from app.domain.models import MetaMode, Recipe
from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_service import RecipeService

router = APIRouter(prefix='/api/admin/cubixcraft-variants', tags=['cubixcraft'])


def _require_editor(request: Request) -> None:
    user = getattr(request.state, 'auth_user', {}) or {}
    if not role_has_permission(user.get('role'), 'recipes:edit', user.get('email')):
        raise HTTPException(status_code=403, detail='Recipe edit permission required')


def _store_path(request: Request) -> Path:
    context = getattr(request.state, 'server_context', None)
    if context is None:
        raise HTTPException(status_code=400, detail='Server context is not available')
    path = Path(context.admin_data_dir) / 'cubixcraft_variants.json'
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _load(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding='utf-8'))
    except Exception:
        return []
    if not isinstance(payload, list):
        return []
    result: list[dict[str, Any]] = []
    for item in payload:
        if not isinstance(item, dict):
            continue
        clone = dict(item)
        clone['active'] = bool(clone.get('active', False))
        result.append(clone)
    return result


def _load_strict(path: Path) -> list[dict[str, Any]]:
    """Read variant state without the legacy endpoint's recovery-to-empty behavior."""
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=503, detail='CubixCraft variant state is unreadable; refusing to create a draft') from exc
    if not isinstance(payload, list) or any(not isinstance(item, dict) for item in payload):
        raise HTTPException(status_code=503, detail='CubixCraft variant state has an invalid shape; refusing to create a draft')
    return [dict(item, active=bool(item.get('active', False))) for item in payload]


def _save(path: Path, variants: list[dict[str, Any]]) -> None:
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(variants, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temp.replace(path)


def _normalize_source(source: str) -> str:
    return source.replace('// CubixRecipes:preferred\n', '').replace('// CubixRecipes:preferred\r\n', '').strip()


def _variant_id(file_path: str, output: str, source: str) -> str:
    payload = f'{file_path}\0{output}\0{source}'.encode('utf-8')
    return hashlib.sha256(payload).hexdigest()[:24]


def _upsert(
    variants: list[dict[str, Any]],
    file_path: str,
    output: str,
    source: str,
    active: bool,
    *,
    preserve_existing_active: bool = False,
    preferred: bool | None = None,
) -> dict[str, Any]:
    source = _normalize_source(source)
    variant_id = _variant_id(file_path, output, source)
    now = datetime.now(timezone.utc).isoformat()
    existing = next((item for item in variants if item.get('id') == variant_id), None)
    if existing is None:
        existing = {
            'id': variant_id,
            'filePath': file_path,
            'output': output,
            'source': source,
            'active': active,
            'createdAt': now,
            'updatedAt': now,
        }
        if preferred is not None:
            existing['preferred'] = bool(preferred)
        variants.append(existing)
    else:
        existing_active = bool(existing.get('active', False))
        existing['source'] = source
        existing['output'] = output
        existing['filePath'] = file_path
        # Importing published recipes must not silently re-enable a variant
        # which an administrator explicitly disabled.  Explicit save/PATCH
        # operations retain their historical behaviour.
        existing['active'] = existing_active if preserve_existing_active else active
        existing['updatedAt'] = now
    return existing


def _canonical_output(recipe: Recipe) -> str:
    modid = recipe.output.canonical_modid or recipe.output.modid
    name = recipe.output.canonical_name or recipe.output.name
    suffix = ''
    if recipe.output.meta_mode == MetaMode.EXACT:
        suffix = f':{recipe.output.meta_value}'
    elif recipe.output.meta_mode == MetaMode.WILDCARD:
        suffix = ':*'
    return f'<{modid}:{name}{suffix}>'


@router.get('')
def list_variants(request: Request, file_path: str = ''):
    _require_editor(request)
    variants = _load_strict(_store_path(request))
    if file_path:
        variants = [item for item in variants if item.get('filePath') == file_path]
    return {'variants': variants}


@router.post('')
async def save_variant(request: Request):
    _require_editor(request)
    payload = await request.json()
    file_path = str(payload.get('filePath') or '').strip()
    output = str(payload.get('output') or '').strip()
    source = str(payload.get('source') or '').strip()
    active = bool(payload.get('active', False))
    if not file_path or not output or not source:
        raise HTTPException(status_code=400, detail='filePath, output and source are required')

    path = _store_path(request)
    variants = _load_strict(path)
    variant = _upsert(variants, file_path, output, source, active)
    _save(path, variants)
    return {'ok': True, 'variant': variant}


@router.post('/sync')
async def sync_published_variants(request: Request):
    _require_editor(request)
    payload = await request.json()
    file_path = str(payload.get('filePath') or '').strip()
    recipes = payload.get('recipes')
    if not file_path or not isinstance(recipes, list):
        raise HTTPException(status_code=400, detail='filePath and recipes are required')

    path = _store_path(request)
    variants = _load_strict(path)
    synced: list[dict[str, Any]] = []
    for recipe in recipes:
        if not isinstance(recipe, dict):
            continue
        output = str(recipe.get('output') or '').strip()
        source = str(recipe.get('source') or '').strip()
        if not output or not source:
            continue
        try:
            parsed = RecipeParser().parse(source).recipe
            preferred = bool(parsed.preferred) if parsed is not None else False
        except Exception:
            # Keep sync's existing tolerant import behaviour for malformed or
            # legacy source, while still detecting the explicit marker.
            preferred = '// CubixRecipes:preferred' in source
        synced.append(_upsert(
            variants,
            file_path,
            output,
            source,
            True,
            preserve_existing_active=True,
            preferred=preferred,
        ))
    _save(path, variants)
    return {'ok': True, 'variants': synced}


@router.post('/draft')
async def save_draft_variant(request: Request):
    """Store an inactive CubixCraft variant without changing a live .zs file.

    This is the safe bridge for the common editor: a tracked active variant is
    never overwritten, and identical drafts are returned as-is.  Publishing
    remains an explicit operation in the legacy CubixCraft workflow.
    """
    _require_editor(request)
    payload = await request.json()
    file_path = str(payload.get('filePath') or '').strip()
    source = str(payload.get('source') or '').strip()
    requested_output = str(payload.get('output') or '').strip()
    if not file_path or not source:
        raise HTTPException(status_code=400, detail='filePath and source are required')
    parser = RecipeParser()
    try:
        parsed = parser.parse(source).recipe
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f'Invalid CubixCraft source: {exc}') from exc
    if parsed is None or parsed.recipe_type != 'cubixcraft_shaped':
        raise HTTPException(status_code=400, detail='Source must contain one CubixCraft shaped recipe')
    # Do not let the parser's first-call behavior turn an arbitrary script into
    # stored variant content.  Only the optional preferred marker and whitespace
    # may surround the one recipe call.
    call = parser._extract_recipe_call(source)
    call_start = source.find(call)
    before = source[:call_start].replace('// CubixRecipes:preferred', '').strip()
    after = source[call_start + len(call):].strip()
    if before or after:
        raise HTTPException(status_code=400, detail='Draft source must contain exactly one CubixCraft recipe statement')
    canonical_source = RecipeService(None, parser).render_recipe(parsed)
    output = _canonical_output(parsed)
    if requested_output:
        try:
            requested = parser.parse_item_ref(requested_output, max_quantity=1_000_000_000)
            requested_canonical = f'<{requested.canonical_modid or requested.modid}:{requested.canonical_name or requested.name}'
            if requested.meta_mode == MetaMode.EXACT:
                requested_canonical += f':{requested.meta_value}'
            elif requested.meta_mode == MetaMode.WILDCARD:
                requested_canonical += ':*'
            requested_canonical += '>'
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f'Invalid output: {exc}') from exc
        if requested_canonical != output:
            raise HTTPException(status_code=400, detail='Output does not match the CubixCraft source')

    path = _store_path(request)
    variants = _load_strict(path)
    # The UI only offers paths already known to the variant store.  Do not
    # broaden this endpoint into an arbitrary filesystem writer.
    known_path = any(str(item.get('filePath') or '') == file_path for item in variants if isinstance(item, dict))
    if not known_path:
        raise HTTPException(status_code=400, detail='filePath must reference a known CubixCraft variant file')
    normalized_source = _normalize_source(canonical_source)
    existing = next(
        (
            item for item in variants
            if item.get('filePath') == file_path
            and item.get('output') == output
            and _normalize_source(str(item.get('source') or '')) == normalized_source
        ),
        None,
    )
    if existing is not None:
        return {'ok': True, 'created': False, 'variant': existing}

    now = datetime.now(timezone.utc).isoformat()
    variant = {
        'id': _variant_id(file_path, output, normalized_source),
        'filePath': file_path,
        'output': output,
        'source': normalized_source,
        'preferred': bool(parsed.preferred),
        'active': False,
        'createdAt': now,
        'updatedAt': now,
    }
    variants.append(variant)
    _save(path, variants)
    return {'ok': True, 'created': True, 'variant': variant}


@router.patch('/{variant_id}')
async def set_variant_state(variant_id: str, request: Request):
    _require_editor(request)
    payload = await request.json()
    if 'active' not in payload:
        raise HTTPException(status_code=400, detail='active is required')
    path = _store_path(request)
    variants = _load_strict(path)
    target = next((item for item in variants if item.get('id') == variant_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail='CubixCraft variant not found')
    target['active'] = bool(payload.get('active'))
    target['updatedAt'] = datetime.now(timezone.utc).isoformat()
    _save(path, variants)
    return {'ok': True, 'variant': target}


@router.delete('/{variant_id}')
def delete_variant(variant_id: str, request: Request):
    _require_editor(request)
    path = _store_path(request)
    variants = _load_strict(path)
    next_variants = [item for item in variants if item.get('id') != variant_id]
    if len(next_variants) == len(variants):
        raise HTTPException(status_code=404, detail='CubixCraft variant not found')
    _save(path, next_variants)
    return {'ok': True}
