"""A global, read-only nickname directory. No upstream writes are exposed."""
import json
from fastapi import APIRouter,Request,Response
from starlette.concurrency import run_in_threadpool
from app.auth.permissions import user_has_permission
from app.nicks import connection, proxy


def require(request, *rights, admin=False):
    user=getattr(request.state,'auth_user',None)
    if not user:raise proxy.error(401,'Authentication required')
    if (admin and not user.get('is_root_admin') and user.get('role') not in connection.ADMIN_RANKS
            or not all(user_has_permission(user,p) for p in rights)):
        raise proxy.error(403,'Forbidden')


def make_nicks_router(auth):
    router=APIRouter(prefix='/api/nicks',tags=['nicks'])

    async def db_call(fn,*args):
        try:return await run_in_threadpool(lambda:fn(auth._require_session_factory(),*args))
        except connection.ConnectionUnavailable as exc:raise proxy.error(503,str(exc)) from None
        except ValueError as exc:raise proxy.error(422,str(exc)) from None

    @router.get('/settings')
    async def settings(request:Request,response:Response):
        require(request,'settings:manage','tab:technical',admin=True)
        response.headers.update(proxy.PRIVATE)
        return await db_call(connection.status)

    @router.put('/settings')
    async def change(request:Request,response:Response):
        require(request,'settings:manage','tab:technical',admin=True)
        response.headers.update(proxy.PRIVATE)
        if request.headers.get('content-type','').split(';')[0].lower()!='application/json':
            raise proxy.error(415,'Требуется JSON.')
        raw=bytearray()
        async for part in request.stream():
            if len(raw)+len(part)>8192:raise proxy.error(413,'Запрос слишком большой.')
            raw.extend(part)
        try:data=json.loads(raw)
        except (ValueError,RecursionError):raise proxy.error(422,'Некорректный JSON.') from None
        return await db_call(connection.save,data)

    @router.get('')
    async def directory(request:Request,response:Response):
        require(request,'tab:nicks')
        response.headers.update(proxy.PRIVATE)
        params=proxy.query(request.query_params.multi_items())
        return await proxy.directory(await db_call(connection.token_for_request),params)

    @router.get('/export.txt')
    async def export(request:Request):
        require(request,'tab:nicks','nicks:export')
        params=proxy.query(request.query_params.multi_items(),export=True)
        return await proxy.export_file(await db_call(connection.token_for_request),params)
    return router
