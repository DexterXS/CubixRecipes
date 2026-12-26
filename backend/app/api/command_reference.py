"""Read and edit the staff command reference; never sends any command to Minecraft."""
import os
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from app.auth.permissions import role_has_permission
from app.storage.command_reference import CommandReferenceStore, ReferenceConflict, ReferenceUnavailable, MAX_REQUEST_BYTES

router=APIRouter(tags=['command-reference'])

def store(request: Request, write=False):
    user=getattr(request.state,'auth_user',None)
    if not user: raise HTTPException(401,'Authentication required')
    permission='recipes:edit' if write else 'templates:create'
    if not role_has_permission(user.get('role'),permission,user.get('email')):
        raise HTTPException(403,'Недостаточно прав для справочника команд')
    context=getattr(request.state,'server_context',None)
    if not context or not getattr(context,'admin_data_dir',None): raise HTTPException(503,'Контекст сервера отсутствует')
    directory=Path(context.admin_data_dir).resolve()
    if directory.parent.name!='servers': raise HTTPException(503,'Невозможно определить общее хранилище')
    directory=directory.parent.parent
    if any(os.environ.get(key) for key in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume):
            raise HTTPException(503,'Постоянное облачное хранилище недоступно')
    return CommandReferenceStore(directory/'command_reference.json')

@router.get('/api/command-reference')
def read_catalog(request: Request):
    try: return store(request).read()
    except ReferenceUnavailable as exc: raise HTTPException(503,str(exc)) from exc

@router.patch('/api/command-reference')
async def edit_catalog(request: Request):
    ref=store(request,True)
    raw=await request.body()
    if len(raw)>MAX_REQUEST_BYTES: raise HTTPException(413,'Файл справочника слишком большой')
    try:
        payload=await request.json()
        if not isinstance(payload,dict) or set(payload)!={'revision','action','value'}: raise ValueError('Некорректная операция')
        return ref.change(payload['revision'],payload['action'],payload['value'])
    except ReferenceConflict as exc: raise HTTPException(409,str(exc)) from exc
    except (ValueError,TypeError) as exc: raise HTTPException(422,str(exc)) from exc
    except ReferenceUnavailable as exc: raise HTTPException(503,str(exc)) from exc
