"""Local proposal API: never communicates with the Minecraft server."""
from __future__ import annotations

from typing import Any
from fastapi import APIRouter, HTTPException, Request, Query

from app.api.item_prices import _store as _imported_store, _require_admin
from app.services.item_price_store import PriceRevisionConflict, PriceStoreError
from app.services.manual_item_prices import ManualItemPriceStore

router = APIRouter(tags=['manual-item-prices'])


def _stores(request: Request):
    imported = _imported_store(request)  # same persistent-directory guard
    return imported, ManualItemPriceStore(imported.path.parent)


def _require_authenticated(request: Request) -> None:
    if not getattr(request.state, 'auth_user', None):
        raise HTTPException(status_code=401, detail='Authentication required')


@router.get('/api/manual-item-prices')
def list_manual_item_prices(request: Request) -> dict[str, Any]:
    _require_authenticated(request)
    try:
        _, manual = _stores(request)
        return manual.read()
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post('/api/admin/manual-item-prices')
def save_manual_item_price(request: Request, payload: dict[str, Any]) -> dict[str, Any]:
    _require_admin(request)
    imported, manual = _stores(request)
    try:
        imported_snapshot = imported.read()
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    # Only the explicit rule fields are accepted from the client.
    rule = {key: payload[key] for key in ('registryName', 'meta', 'nbt', 'flags', 'price') if key in payload}
    try:
        return manual.upsert(rule, payload.get('expected_revision'), imported_snapshot)
    except PriceRevisionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PriceStoreError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.delete('/api/admin/manual-item-prices/{change_id}')
def revoke_manual_item_price(request: Request, change_id: str, expected_revision: int = Query(ge=0)) -> dict[str, Any]:
    _require_admin(request)
    try:
        _, manual = _stores(request)
        return manual.revoke(change_id, expected_revision)
    except PriceRevisionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except PriceStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except KeyError as exc:
        raise HTTPException(status_code=404, detail='Manual price proposal not found') from exc
