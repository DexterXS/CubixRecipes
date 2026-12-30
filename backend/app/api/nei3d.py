"""Server-scoped active 3D NEI and strictly private staged archives."""
from fastapi import APIRouter,HTTPException,Request,Query
from fastapi.responses import JSONResponse,Response
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel,Field
from app.auth.permissions import user_has_permission, is_root_admin_email
from app.services.nei3d_bundle import Nei3DBundleStore,CHUNK_BYTES,MAX_BUNDLE

NO_STORE={'Cache-Control':'private, no-store','Vary':'Cookie, X-Server-Id','X-Content-Type-Options':'nosniff'}
ADMIN_RANKS={'admin','senior_admin','deputy_manager','manager'}
ACTIVE_CACHE={**NO_STORE,'Cache-Control':'private, max-age=86400, immutable'}

def require_preview_admin(request:Request):
    user=getattr(request.state,'auth_user',{}) or {}
    ctx=getattr(request.state,'server_context',None)
    if not ctx or (not user.get('is_root_admin') and user.get('role') not in ADMIN_RANKS) or not user_has_permission(user,'mod-icons:manage'):
        raise HTTPException(403,'Admin 3D NEI preview access required',headers=NO_STORE)
    owner=str(user.get('id') or user.get('email') or '')
    if not owner:raise HTTPException(403,'Authentication required',headers=NO_STORE)
    return Nei3DBundleStore(ctx.admin_data_dir/'nei3d'),owner

def ok(data):return JSONResponse(data,headers=NO_STORE)

def require_active_reader(request:Request):
    user=getattr(request.state,'auth_user',{}) or {}
    ctx=getattr(request.state,'server_context',None)
    if not ctx or not (user.get('id') or user.get('email')) or not user_has_permission(user,'view'):
        raise HTTPException(403,'Server view access required',headers=NO_STORE)
    return Nei3DBundleStore(ctx.admin_data_dir/'nei3d')

def active_call(request,method,*args):
    store=require_active_reader(request)
    try:return getattr(store,method)(*args)
    except KeyError:raise HTTPException(404,'Active release not found',headers=NO_STORE) from None
    except ValueError as exc:raise HTTPException(400,str(exc),headers=NO_STORE) from None

class PublishRelease(BaseModel):
    version:str|None=None
    expected_active:str|None=None
    confirmed:bool=False

def call(request,method,*args):
    store,owner=require_preview_admin(request)
    try:return getattr(store,method)(*args)
    except KeyError:raise HTTPException(404,'Not found',headers=NO_STORE) from None
    except ValueError as exc:raise HTTPException(400,str(exc),headers=NO_STORE) from None

class DeleteRelease(BaseModel):
    expected_active:str|None
    confirmed:bool=False

class StartUpload(BaseModel):
    filename:str=Field(max_length=180)
    size:int=Field(gt=0,le=MAX_BUNDLE)

def make_nei3d_router():
    router=APIRouter(prefix='/api/admin/nei3d')
    @router.get('/versions')
    def versions(request:Request):
        active=call(request,'active_version')
        return ok({'versions':call(request,'versions_list'),'active_version':active,'legacy_active':not active})
    @router.post('/publish')
    def publish(request:Request,payload:PublishRelease):
        store,owner=require_preview_admin(request)
        user=request.state.auth_user
        if not (user.get('is_root_admin') or is_root_admin_email(user.get('email'))):
            raise HTTPException(403,'Only the owner may publish an active release',headers=NO_STORE)
        if not payload.confirmed:
            raise HTTPException(400,'Explicit release confirmation required',headers=NO_STORE)
        try:return ok(store.set_active(payload.version,payload.expected_active,owner))
        except KeyError:raise HTTPException(404,'Release not found',headers=NO_STORE) from None
        except ValueError as exc:raise HTTPException(409,str(exc),headers=NO_STORE) from None
    @router.post('/versions/{version}/delete')
    def delete_release(request:Request,version:str,payload:DeleteRelease):
        store,owner=require_preview_admin(request)
        user=request.state.auth_user
        if not (user.get('is_root_admin') or is_root_admin_email(user.get('email'))):
            raise HTTPException(403,'Only the owner may delete a release',headers=NO_STORE)
        if not payload.confirmed:
            raise HTTPException(400,'Explicit deletion confirmation required',headers=NO_STORE)
        try:return ok(store.delete_version(version,payload.expected_active))
        except KeyError:raise HTTPException(404,'Release not found',headers=NO_STORE) from None
        except ValueError as exc:raise HTTPException(409,str(exc),headers=NO_STORE) from None
    @router.post('/uploads')
    def upload_start(request:Request,payload:StartUpload):
        _,owner=require_preview_admin(request);return ok(call(request,'start',owner,payload.filename,payload.size))
    @router.put('/uploads/{uid}/chunks/{index}')
    async def upload_chunk(request:Request,uid:str,index:int):
        _,owner=require_preview_admin(request)
        buf=bytearray()
        async for part in request.stream():
            if len(buf)+len(part)>CHUNK_BYTES:raise HTTPException(413,'Chunk too large',headers=NO_STORE)
            buf.extend(part)
        return ok(await run_in_threadpool(call,request,'append',uid,owner,index,bytes(buf)))
    @router.post('/uploads/{uid}/finish')
    def upload_finish(request:Request,uid:str):
        _,owner=require_preview_admin(request);return ok(call(request,'finish',uid,owner))
    @router.get('/uploads/{uid}')
    def upload_status(request:Request,uid:str):
        _,owner=require_preview_admin(request);return ok(call(request,'status',uid,owner))
    @router.get('/items')
    def items(request:Request,version:str,q:str=Query('',max_length=140),page:int=Query(1,ge=1,le=10000),limit:int=Query(48,ge=1,le=96),structures:bool=False):
        return ok(call(request,'items',version,q,page,limit,structures))
    @router.get('/icon-index')
    def icon_index(request:Request,version:str):return ok(call(request,'icon_index',version))
    @router.get('/items/{key}')
    def item(request:Request,key:int,version:str):
        return ok(call(request,'item',version,key))
    @router.get('/files/{path:path}')
    def resource(request:Request,path:str,version:str):
        data=call(request,'resource',version,path)
        media='image/png' if path.endswith('.png') else 'application/json' if path.endswith('.json') else 'text/plain' if path.endswith('.obj') else 'application/octet-stream'
        return Response(data,media_type=media,headers=NO_STORE)
    active=APIRouter(prefix='/api/nei3d')
    @active.get('/active')
    def current(request:Request):
        version=active_call(request,'active_version')
        return ok({'version':version,'mode':'3d' if version else 'legacy'})
    @active.get('/icon-index')
    def active_index(request:Request,version:str):
        if 'gzip' in request.headers.get('accept-encoding','').lower() and 'gzip;q=0' not in request.headers.get('accept-encoding','').lower():
            data=active_call(request,'published_index_gzip',version)
            if data is not None:return Response(data,media_type='application/json',headers={**NO_STORE,'Vary':'Cookie, X-Server-Id, Accept-Encoding','Content-Encoding':'gzip'})
        return JSONResponse(active_call(request,'published_index',version),headers=NO_STORE)
    @active.get('/items/{key}')
    def active_model(request:Request,key:int,version:str):
        return JSONResponse(active_call(request,'published_item',version,key),headers=ACTIVE_CACHE)
    @active.get('/files/{path:path}')
    def active_resource(request:Request,path:str,version:str):
        data=active_call(request,'published_resource',version,path)
        media='image/png' if path.endswith('.png') else 'application/json' if path.endswith('.json') else 'text/plain' if path.endswith('.obj') else 'application/octet-stream'
        return Response(data,media_type=media,headers=ACTIVE_CACHE)
    combined=APIRouter();combined.include_router(router);combined.include_router(active)
    return combined
