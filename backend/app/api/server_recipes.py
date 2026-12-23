"""Authenticated read-only API for imported server recipe observations."""
from __future__ import annotations
from fastapi import APIRouter, HTTPException, Request, Query
from app.services.server_recipe_catalog import ServerRecipeCatalog
from app.storage.server_recipe_snapshots import SnapshotStorageError

router=APIRouter(tags=['server-recipes'])


def _service(request):
    if not getattr(request.state,'auth_user',None): raise HTTPException(401,'Authentication required')
    context=getattr(request.state,'server_context',None)
    if context is None: raise HTTPException(503,'Server context unavailable')
    return ServerRecipeCatalog(context)


def _invoke(fn):
    try: return fn()
    except KeyError as exc: raise HTTPException(404,'Snapshot or recipe not found') from exc
    except ValueError as exc: raise HTTPException(422,str(exc)) from exc
    except SnapshotStorageError as exc: raise HTTPException(503,str(exc)) from exc


@router.get('/api/server-recipes/status')
def server_recipe_status(request:Request,run_id:str|None=Query(default=None,max_length=128)):
    return _invoke(lambda:_service(request).status(run_id))


@router.get('/api/server-recipes')
def list_server_recipes(request:Request,q:str=Query('',max_length=160),mod:str=Query('',max_length=100),
                        source:str=Query('',max_length=128),missing_site:bool=False,
                        offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100)):
    return _invoke(lambda:_service(request).search(q,mod,source,missing_site,offset,limit))


@router.get('/api/server-recipes/detail')
def server_recipe_detail(request:Request,run_id:str=Query(...,min_length=1,max_length=128),id:str=Query(...,min_length=1,max_length=128)):
    return _invoke(lambda:_service(request).detail(run_id,id))


@router.get('/api/server-recipes/editor-preview')
def server_recipe_editor_preview(request:Request,run_id:str=Query(...,min_length=1,max_length=128),id:str=Query(...,min_length=1,max_length=128)):
    from app.services.server_recipe_editor import server_recipe_editor_preview as preview
    return _invoke(lambda:preview(_service(request).ctx,run_id,id))
