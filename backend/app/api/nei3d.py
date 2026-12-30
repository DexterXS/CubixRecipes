"""Admin-only side-by-side 3D NEI preview; no public assets or legacy source switch."""
from fastapi import APIRouter,HTTPException,Request,Query
from fastapi.responses import JSONResponse,Response
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel,Field
from app.auth.permissions import user_has_permission
from app.services.nei3d_bundle import Nei3DBundleStore,CHUNK_BYTES,MAX_BUNDLE

NO_STORE={'Cache-Control':'private, no-store','Vary':'Cookie, X-Server-Id','X-Content-Type-Options':'nosniff'}
ADMIN_RANKS={'admin','senior_admin','deputy_manager','manager'}

def require_preview_admin(request:Request):
    user=getattr(request.state,'auth_user',{}) or {}
    ctx=getattr(request.state,'server_context',None)
    if not ctx or (not user.get('is_root_admin') and user.get('role') not in ADMIN_RANKS) or not user_has_permission(user,'mod-icons:manage'):
        raise HTTPException(403,'Admin 3D NEI preview access required',headers=NO_STORE)
    owner=str(user.get('id') or user.get('email') or '')
    if not owner:raise HTTPException(403,'Authentication required',headers=NO_STORE)
    return Nei3DBundleStore(ctx.admin_data_dir/'nei3d'),owner

def ok(data):return JSONResponse(data,headers=NO_STORE)
def call(request,method,*args):
    store,owner=require_preview_admin(request)
    try:return getattr(store,method)(*args)
    except KeyError:raise HTTPException(404,'Not found',headers=NO_STORE) from None
    except ValueError as exc:raise HTTPException(400,str(exc),headers=NO_STORE) from None

class StartUpload(BaseModel):
    filename:str=Field(max_length=180)
    size:int=Field(gt=0,le=MAX_BUNDLE)

def make_nei3d_router():
    router=APIRouter(prefix='/api/admin/nei3d')
    @router.get('/versions')
    def versions(request:Request):return ok({'versions':call(request,'versions_list'),'legacy_active':True})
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
    return router
