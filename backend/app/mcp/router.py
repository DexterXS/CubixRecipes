"""Authenticated stateless MCP Streamable HTTP endpoint, as a separate narrow API."""
from __future__ import annotations
import json
import os
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from app.auth.permissions import user_has_permission, normalize_email
from app.mcp.bestiary import BESTIARY_TOOL_NAMES, bestiary_link_summary
from app.mcp.keys import McpKeyStore, KeyStoreError
from app.mcp.models import KeyCreate
from app.mcp.tools import RecipeTools, descriptors

PROTOCOLS={'2025-03-26','2025-06-18','2025-11-25'}
MAX_BODY=512*1024
HEADERS={'Cache-Control':'no-store'}


def make_mcp_router(server_manager,auth_service,access_store,admin_dir,serialize,station,origins):
    router=APIRouter(tags=['recipe-mcp'])
    keys=McpKeyStore(Path(admin_dir)/'mcp_keys.json')
    allowed_origins={x.rstrip('/') for x in [*origins,os.environ.get('APP_PUBLIC_URL','')] if x}

    def persistent():
        if os.environ.get('RAILWAY_PROJECT_ID') or os.environ.get('RAILWAY_SERVICE_ID'):
            volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
            if not volume.is_dir() or not keys.path.resolve().is_relative_to(volume):
                raise HTTPException(503,'Persistent MCP key storage unavailable')

    def check_origin(request):
        origin=request.headers.get('origin')
        if origin and origin.rstrip('/') not in allowed_origins and origin.rstrip('/') != str(request.base_url).rstrip('/'):
            raise HTTPException(403,'Origin not allowed')

    def key_context(request):
        check_origin(request)
        persistent()
        user=getattr(request.state,'auth_user',None)
        context=getattr(request.state,'server_context',None)
        if not user or not context or not user_has_permission(user, 'mcp:use') or not user_has_permission(user, 'templates:create'):
            raise HTTPException(403,'Recipe draft access required')
        return user,context

    @router.get('/api/mcp/keys')
    def list_keys(request:Request):
        user,ctx=key_context(request)
        try:
            return JSONResponse({'keys':keys.list(user['id'],ctx.server_id)},headers=HEADERS)
        except (OSError,KeyStoreError):
            raise HTTPException(503,'MCP key storage unavailable')

    @router.post('/api/mcp/keys')
    def create_key(request:Request,payload:KeyCreate):
        user,ctx=key_context(request)
        try:
            return JSONResponse(keys.create(user,ctx.server_id,payload.label,payload.days),headers=HEADERS)
        except KeyStoreError as exc:
            raise HTTPException(409,str(exc))

    @router.delete('/api/mcp/keys/{id}')
    def revoke_key(request:Request,id:str):
        user,ctx=key_context(request)
        try:
            keys.revoke(id,user['id'],ctx.server_id)
            return JSONResponse({'ok':True},headers=HEADERS)
        except KeyError:
            raise HTTPException(404,'Key not found')

    def authenticate(request):
        persistent()
        check_origin(request)
        authorization=request.headers.get('authorization','')
        if not authorization.startswith('Bearer '):
            raise HTTPException(401,'MCP bearer key required',headers={'WWW-Authenticate':'Bearer'})
        try:
            saved=keys.authenticate(authorization[7:])
            if not saved:
                raise HTTPException(401,'Invalid or expired MCP key',headers={'WWW-Authenticate':'Bearer'})
            # A sleeping database may not have been ready at application startup.
            # Reuse AuthService's bounded, lock-protected retry after validating
            # the bearer key. Requests without a valid key cannot trigger a retry.
            auth_service.ensure_connected(wait_for_retry=True)
            if not auth_service.is_configured:
                raise HTTPException(503,'Authentication unavailable')
            user=auth_service.get_user(saved['user_id'])
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(503,'MCP authentication unavailable')
        if not user or normalize_email(user.email)!=saved['email']:
            raise HTTPException(401,'Account not found')
        user=user.as_dict()
        from app.auth.hybrid_access import resolve_user
        user=resolve_user(auth_service,admin_dir,user,saved['server'],server_ids=[s['id'] for s in getattr(server_manager,'servers',[{'id':saved['server']}])])
        if not access_store.is_allowed(user) or not user_has_permission(user, 'mcp:use') or not user_has_permission(user, 'templates:create'):
            raise HTTPException(403,'MCP recipe access denied')
        if any(v and v!=saved['server'] for v in (request.headers.get('X-Server-Id'),request.query_params.get('server'),request.query_params.get('server_id'))):
            raise HTTPException(403,'MCP key is bound to another server')
        context=server_manager.get_context(saved['server'])
        if not context:
            raise HTTPException(404,'Configured server not found')
        return user,context

    def error(id,code,message):
        return JSONResponse({'jsonrpc':'2.0','id':id,'error':{'code':code,'message':message}},headers=HEADERS)

    @router.post('/api/mcp')
    async def mcp(request:Request):
        user,context=await run_in_threadpool(authenticate,request)
        protocol=request.headers.get('MCP-Protocol-Version')
        if protocol and protocol not in PROTOCOLS:
            raise HTTPException(400,'Unsupported MCP protocol version; use 2025-11-25')
        parts=[]
        size=0
        async for part in request.stream():
            size+=len(part)
            if size>MAX_BODY:
                raise HTTPException(413,'MCP request too large')
            parts.append(part)
        try:
            msg=json.loads(b''.join(parts))
        except (ValueError,UnicodeError):
            return error(None,-32700,'Parse error')
        if not isinstance(msg,dict) or msg.get('jsonrpc')!='2.0' or not isinstance(msg.get('method'),str):
            return error(None,-32600,'Invalid request')
        id=msg.get('id')
        method=msg['method']
        params=msg.get('params',{})
        if not isinstance(params,dict) or (id is not None and (isinstance(id,bool) or not isinstance(id,(str,int)))):
            return error(None,-32600,'Invalid request')
        if 'id' not in msg:
            # Never execute tool side effects for a notification.
            return Response(status_code=202,headers=HEADERS)
        if method=='initialize':
            wanted=params.get('protocolVersion')
            result={'protocolVersion':wanted if isinstance(wanted,str) and wanted in PROTOCOLS else '2025-11-25',
                    'capabilities':{'tools':{'listChanged':False}},'serverInfo':{'name':'CubixRecipes','version':'1.0.0'},
                    'instructions':'Script writes are draft-only. Admin snapshot sync writes observed game catalogue only, never scripts or game data. Check imported prices, registry and recipe coverage. Never infer absence of native mod recipes. Export selected drafts only; no live writes. Bestiary tools save private website drafts only; never execute ZenScript or install it. MCP request limit is 512 KiB including JSON.'}
        elif method=='ping':
            result={}
        elif method=='tools/list':
            result={'tools':descriptors(user)}
        elif method=='tools/call':
            try:
                name=params.get('name')
                if not isinstance(name,str):
                    return error(id,-32602,'Missing tool name')
                args=params.get('arguments',{})
                if not isinstance(args,dict):
                    return error(id,-32602,'Arguments must be an object')
                value=await run_in_threadpool(RecipeTools(context,user,serialize,station).call,name,args)
                result={'content':[{'type':'text','text':json.dumps(value,ensure_ascii=False,allow_nan=False)}],'structuredContent':value,'isError':False}
                if name in BESTIARY_TOOL_NAMES:
                    result['content'].append({'type':'text','text':bestiary_link_summary(value)})
            except (ValueError,KeyError,PermissionError) as exc:
                result={'content':[{'type':'text','text':str(exc)[:4000]}],'isError':True}
            except Exception:
                result={'content':[{'type':'text','text':'Recipe service temporarily unavailable'}],'isError':True}
        else:
            return error(id,-32601,'Method not found')
        return JSONResponse({'jsonrpc':'2.0','id':id,'result':result},headers=HEADERS)
    return router
