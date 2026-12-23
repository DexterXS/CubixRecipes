"""MCP item-price table API.

This API deliberately stores the raw server rules instead of joining prices to
the catalog.  That keeps missing catalog entries and NBT-specific rules
available for later use and makes replace/merge semantics predictable.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request

from app.auth.permissions import role_has_permission
from app.services.item_price_store import ItemPriceStore, PriceRevisionConflict, PriceStoreError, validate_rows


router = APIRouter(tags=['item-prices'])


def _store(request: Request) -> ItemPriceStore:
    context = getattr(getattr(request, 'state', None), 'server_context', None)
    if context is None or not getattr(context, 'admin_data_dir', None):
        raise HTTPException(status_code=503, detail='Server context is unavailable')
    admin_dir = Path(context.admin_data_dir).resolve()
    # On Railway the file must live under the attached persistent mount. A
    # bad deployment configuration should NOT silently write to ephemeral disk.
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID', 'RAILWAY_ENVIRONMENT')):
        volume = Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not admin_dir.is_relative_to(volume):
            raise HTTPException(status_code=503, detail='Persistent Railway volume is not available for item prices')
    return ItemPriceStore(admin_dir)


def _require_admin(request: Request) -> None:
    user = getattr(getattr(request, 'state', None), 'auth_user', None) or {}
    if not role_has_permission(user.get('role'), 'prices:manage', user.get('email')):
        raise HTTPException(status_code=403, detail='Item prices require administrator access')


def _payload_data(payload: Any) -> Any:
    if not isinstance(payload, dict) or 'data' not in payload:
        raise HTTPException(status_code=400, detail='data must be an MCP price object or array')
    return payload['data']


def _mode(payload: Any) -> Literal['replace', 'merge']:
    value = payload.get('mode') if isinstance(payload, dict) else None
    if value not in {'replace', 'merge'}:
        raise HTTPException(status_code=400, detail="mode must be 'replace' or 'merge'")
    return value


def _validated(payload: Any) -> list[dict[str, Any]]:
    try:
        return validate_rows(_payload_data(payload))
    except PriceStoreError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get('/api/item-prices')
def get_item_prices(request: Request) -> dict[str, Any]:
    try:
        return _store(request).read()
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post('/api/admin/item-prices/preview')
def preview_item_prices(request: Request, payload: dict[str, Any]) -> dict[str, Any]:
    _require_admin(request)
    mode = _mode(payload)
    incoming = _validated(payload)
    try:
        return _store(request).preview(incoming, mode)
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post('/api/admin/item-prices/import')
def import_item_prices(request: Request, payload: dict[str, Any]) -> dict[str, Any]:
    _require_admin(request)
    mode = _mode(payload)
    incoming = _validated(payload)
    expected = payload.get('expected_revision')
    if isinstance(expected, bool) or not isinstance(expected, int) or expected < 0:
        raise HTTPException(status_code=400, detail='expected_revision must be a non-negative integer')
    try:
        return _store(request).import_rows(incoming, mode, expected)
    except PriceRevisionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
