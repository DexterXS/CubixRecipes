"""Authenticated website mechanism drafts; no game commands or file writes."""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from app.auth.permissions import user_has_permission
from app.machines.adapters import adapter_catalog, render_machine_recipe
from app.machines.model import (
    MAX_REQUEST_BYTES, MachineValidationError, revision, validate_adapter_binding,
    validate_template, validate_values,
)
from app.machines.store import MachineConflict, MachineStoreError, store_for_context


router=APIRouter(tags=['machines'])
_NO_STORE={'Cache-Control':'no-store'}


def _error(status: int, detail: str):
    return HTTPException(status_code=status,detail=detail,headers=_NO_STORE)


def _store(request: Request, response: Response, *, edit=False):
    response.headers['Cache-Control']='no-store'
    user=getattr(request.state,'auth_user',None)
    if not user:
        raise _error(401,'Authentication required')
    if not user_has_permission(user,'tab:machines') or edit and not user_has_permission(user,'machines:edit'):
        raise _error(403,'Недостаточно прав для редактора механизмов')
    context=getattr(request.state,'server_context',None)
    if edit:
        selected=request.headers.get('X-Server-Id')
        if not selected or selected!=getattr(context,'server_id',None):
            raise _error(400,'Выберите сервер перед редактированием механизмов')
    try:
        return store_for_context(context)
    except MachineStoreError as exc:
        raise _error(503,str(exc)) from exc


def _pairs(pairs):
    result={}
    for key,value in pairs:
        if key in result:
            raise MachineValidationError('Повторяющийся ключ JSON')
        result[key]=value
    return result


def _invalid_constant(value):
    raise MachineValidationError('Недопустимое число JSON')


async def _payload(request: Request) -> Any:
    chunks=[];size=0
    async for chunk in request.stream():
        size+=len(chunk)
        if size>MAX_REQUEST_BYTES:
            raise _error(413,'Запрос слишком большой')
        chunks.append(chunk)
    try:
        return json.loads(b''.join(chunks).decode('utf-8'),object_pairs_hook=_pairs,parse_constant=_invalid_constant)
    except (ValueError,TypeError,UnicodeError,RecursionError) as exc:
        raise _error(422,'Некорректный JSON') from exc


def _call(fn,*args):
    try:
        return fn(*args)
    except MachineConflict as exc:
        raise _error(409,str(exc)) from exc
    except (MachineValidationError,ValueError,TypeError,RecursionError) as exc:
        raise _error(422,str(exc)) from exc
    except MachineStoreError as exc:
        raise _error(503,str(exc)) from exc


@router.get('/api/machines')
def get_machines(request: Request,response: Response):
    return _call(_store(request,response).read)


@router.patch('/api/machines')
async def change_machines(request: Request,response: Response):
    store=_store(request,response,edit=True)
    data=await _payload(request)
    if not isinstance(data,dict) or set(data)!={'revision','action','value'} or not isinstance(data['action'],str):
        raise _error(422,'Некорректная операция каталога')
    return await run_in_threadpool(_call,store.change,data['revision'],data['action'],data['value'])


@router.get('/api/machines/adapters')
def get_machine_adapters(request: Request,response: Response):
    _store(request,response)
    return {'templates':adapter_catalog()}


def _preview(store,data):
    if not isinstance(data,dict) or not {'template','values'}<=data.keys() or data.keys()-{'template','values','mode','oldValues','templateRevision'}:
        raise MachineValidationError('Некорректные данные предпросмотра')
    mode=data.get('mode','add')
    if not isinstance(mode,str) or mode not in {'add','replace'}:
        raise MachineValidationError('Неизвестный режим генерации')
    if mode=='replace' and 'oldValues' not in data:
        raise MachineValidationError('Замена требует точных значений старого рецепта')
    if mode=='add' and 'oldValues' in data:
        raise MachineValidationError('Старый рецепт нужен только при замене')
    template=validate_template(data['template'])
    if template['status']!='active':
        raise MachineConflict('Механизм в архиве')
    if template['adapter']['kind']=='legacy':
        raise MachineValidationError('Исторические шаблоны доступны только для изучения; экспорт .zs запрещён')
    if mode=='replace' and template['adapter']['kind']!='verified':
        raise MachineValidationError('Замена доступна только для проверенных адаптеров')
    if 'templateRevision' in data and revision(data['templateRevision'])!=template['revision']:
        raise MachineConflict('Ревизия рецепта не соответствует механизму')
    # A registry template can be previewed before saving. For a saved ID,
    # never let an obsolete revision export against the changed declaration.
    saved=next((x for x in store.read()['templates'] if x['id']==template['id']),None)
    if saved is not None and saved!=template:
        raise MachineConflict('Механизм изменён или архивирован. Обновите редактор.')
    validate_adapter_binding(template)
    values=validate_values(data['values'],template)
    if template['adapter']['kind']=='custom':
        from app.machines.custom_draft import render_custom_draft
        code=render_custom_draft(template,values)
        return {'code':code,'verified':False,'draftOnly':True,'format':'text',
                'warnings':['Это черновой текст: сигнатура неизвестна и в игре не проверялась.']}
    if mode=='replace':
        old=validate_values(data['oldValues'],template)
        code=render_machine_recipe(template,values,mode=mode,old_values=old)
    else:
        code=render_machine_recipe(template,values,mode=mode)
    from app.machines.adapters import adapter_export_metadata
    metadata=adapter_export_metadata(template)
    warnings=['Формат проверен по документации и известным конфигурациям Minecraft 1.7.10; текущая сборка Cubix не тестировалась.',
              'Проверьте соответствие установленному моду и конфликтующие рецепты перед применением.']
    if mode=='replace':
        warnings.append('Удаление рассчитано по переданному точному старому рецепту. Некоторые версии Thermal Expansion могут потребовать перезапуск или не поддержать замену во время работы.')
    warnings.extend(metadata.get('warnings',[]))
    warnings=list(dict.fromkeys(warnings))
    return {'code':code,'verified':True,'draftOnly':False,'format':metadata['format'],
            **({'filename':metadata['filename']} if metadata.get('filename') else {}),'warnings':warnings}


@router.post('/api/machines/preview')
async def preview_machine_recipe(request: Request,response: Response):
    store=_store(request,response,edit=True)
    data=await _payload(request)
    return await run_in_threadpool(_call,_preview,store,data)
