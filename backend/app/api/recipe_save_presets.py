"""Authenticated save destination preferences (no recipe-file operations)."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request

from app.auth.permissions import role_has_permission
from app.storage.recipe_save_presets import (
    RecipeSavePresetStore, SavePresetRevisionConflict,
    SavePresetStoreError, SavePresetValidationError,
)

router = APIRouter(tags=['recipe-save-presets'])


def _store(request: Request, *, write: bool = False) -> RecipeSavePresetStore:
    user = getattr(request.state, 'auth_user', None) or {}
    user_id = user.get('id')
    if isinstance(user_id, bool) or not isinstance(user_id, int) or user_id < 1:
        raise HTTPException(status_code=401, detail='Authentication required')
    if write and not role_has_permission(user.get('role'), 'files:add', user.get('email')):
        raise HTTPException(status_code=403, detail='Save destinations require permission to add files')
    context = getattr(request.state, 'server_context', None)
    if context is None or not getattr(context, 'admin_data_dir', None):
        raise HTTPException(status_code=503, detail='Server context is unavailable')
    admin_dir = Path(context.admin_data_dir).resolve()
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID', 'RAILWAY_ENVIRONMENT')):
        volume = Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not admin_dir.is_relative_to(volume):
            raise HTTPException(status_code=503, detail='Persistent Railway volume is not available for save destination presets')
    return RecipeSavePresetStore(admin_dir, user_id)


@router.get('/api/recipe-save-presets')
def get_recipe_save_presets(request: Request) -> dict[str, Any]:
    try:
        return _store(request).read()
    except SavePresetStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.put('/api/recipe-save-presets')
def put_recipe_save_presets(request: Request, payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return _store(request, write=True).save(payload)
    except SavePresetRevisionConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SavePresetValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except SavePresetStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
