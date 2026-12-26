"""Authenticated bestiary draft API: no recipe or game-script writes."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request, Response

from app.auth.permissions import user_has_permission
from app.storage.bestiary_drafts import (
    BestiaryDraftStore, DraftConflict, DraftNotFound, DraftStoreError, DraftValidationError, bestiary_store_for_context,
)

router = APIRouter(tags=['bestiary-drafts'])


def _store(request: Request, response: Response) -> BestiaryDraftStore:
    response.headers['Cache-Control'] = 'no-store'
    user = getattr(request.state, 'auth_user', None) or {}
    user_id = user.get('id')
    if isinstance(user_id, bool) or not isinstance(user_id, int) or user_id < 1:
        raise HTTPException(status_code=401, detail='Authentication required')
    if not user_has_permission(user, 'tab:bestiary' if request.method=='GET' else 'bestiary:edit'):
        raise HTTPException(status_code=403, detail='Draft permission required')
    context = getattr(request.state, 'server_context', None)
    try:
        return bestiary_store_for_context(context, user_id)
    except DraftStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _call(operation, *args):
    try:
        return operation(*args)
    except DraftNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except DraftConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except DraftValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except DraftStoreError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get('/api/bestiary-drafts')
def list_bestiary_drafts(request: Request, response: Response) -> dict[str, Any]:
    return {'drafts': _call(_store(request, response).list)}


@router.get('/api/bestiary-drafts/{draft_id}')
def get_bestiary_draft(draft_id: str, request: Request, response: Response) -> dict[str, Any]:
    return _call(_store(request, response).get, draft_id)


@router.post('/api/bestiary-drafts', status_code=201)
def create_bestiary_draft(request: Request, response: Response, payload: dict[str, Any]) -> dict[str, Any]:
    return _call(_store(request, response).create, payload)


@router.put('/api/bestiary-drafts/{draft_id}')
def update_bestiary_draft(draft_id: str, request: Request, response: Response, payload: dict[str, Any]) -> dict[str, Any]:
    return _call(_store(request, response).update, draft_id, payload)

@router.delete('/api/bestiary-drafts/{draft_id}', status_code=204)
def delete_bestiary_draft(draft_id: str, request: Request, response: Response, revision: int = Query(..., ge=1)) -> Response:
    _call(_store(request, response).delete, draft_id, revision)
    return Response(status_code=204, headers={'Cache-Control': 'no-store'})
