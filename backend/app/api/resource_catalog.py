"""Active resource catalogue (no Item Intelligence database dependency)."""
from __future__ import annotations
from typing import Any
from fastapi import APIRouter, HTTPException, Request, Query
from app.auth.permissions import role_has_permission
from app.api.item_prices import _store as persistent_store_guard
from app.services.resource_catalog import ResourceCatalog
from app.storage.resource_annotations import AnnotationConflict, AnnotationStoreError

router=APIRouter(tags=['resource-catalog'])


def _service(request:Request,write=False):
    user=getattr(request.state,'auth_user',None)
    if not user: raise HTTPException(401,'Authentication required')
    if write and not role_has_permission(user.get('role'),'recipes:edit',user.get('email')):
        raise HTTPException(403,'Resource annotation requires administrator access')
    persistent_store_guard(request)
    return ResourceCatalog(request.state.server_context)


def _invoke(fn):
    try: return fn()
    except KeyError as exc: raise HTTPException(404,'Exact item variant not found') from exc
    except AnnotationConflict as exc: raise HTTPException(409,str(exc)) from exc
    except AnnotationStoreError as exc: raise HTTPException(503,str(exc)) from exc
    except ValueError as exc: raise HTTPException(422,str(exc)) from exc


@router.get('/api/resource-catalog')
def list_resources(request:Request,q:str=Query('',max_length=160),mod:str=Query('',max_length=100),
                   tag:str=Query('',max_length=80),offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),
                   tags:list[str]|None=Query(default=None,max_length=8),domain:str=Query('',max_length=80),family:str=Query('',max_length=80),stage:int|None=Query(default=None,ge=0,le=7)):
    return _invoke(lambda:_service(request).search(q,mod,tag,offset,limit,tags,domain,family,stage))


@router.get('/api/resource-catalog/profile')
def get_profile(request:Request,raw:str=Query(...,min_length=1,max_length=8192)):
    return _invoke(lambda:_service(request).profile(raw))


@router.get('/api/resource-catalog/similar')
def get_similar(request:Request,raw:str=Query(...,min_length=1,max_length=8192),limit:int=Query(12,ge=1,le=50),mode:str=Query('semantic',pattern='^(semantic|visual)$')):
    return _invoke(lambda:_service(request).similar(raw,limit,mode))


@router.patch('/api/resource-catalog/annotation')
def update_annotation(request:Request,payload:dict[str,Any]):
    allowed={'raw','expected_revision','tags','purpose','local_notes','rarity','color','form','category','material','roles','progression_stage'}
    if set(payload)-allowed or not {'raw','expected_revision','tags'}.issubset(payload):
        raise HTTPException(422,'Invalid annotation fields')
    return _invoke(lambda:_service(request,True).annotate(payload))

@router.patch('/api/resource-catalog/progression')
def update_progression(request:Request,payload:dict[str,Any]):
    if set(payload)!={'raw','expected_revision','stage'}:
        raise HTTPException(422,'Expected raw, expected_revision and stage')
    return _invoke(lambda:_service(request,True).annotate({
        'raw':payload['raw'],'expected_revision':payload['expected_revision'],'progression_stage':payload['stage']}))
