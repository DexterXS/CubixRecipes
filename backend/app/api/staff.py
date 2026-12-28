"""Personnel routes. Authorization is enforced here independently of recipe roles."""
import os
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request,Response
from app.staff import store as domain,source,writer,shop

router=APIRouter(prefix='/api/personnel',tags=['personnel'])

def context(request):
    user=getattr(request.state,'auth_user',None)
    if not user: raise HTTPException(401,'Authentication required')
    server=getattr(request.state,'server_context',None)
    if not server or not getattr(server,'admin_data_dir',None): raise HTTPException(503,'Хранилище недоступно')
    directory=Path(server.admin_data_dir).resolve()
    if directory.parent.name!='servers': raise HTTPException(503,'Общее хранилище недоступно')
    directory=directory.parent.parent
    if any(os.environ.get(k) for k in ('RAILWAY_PROJECT_ID','RAILWAY_SERVICE_ID','RAILWAY_ENVIRONMENT')):
        volume=Path(os.environ.get('RAILWAY_VOLUME_MOUNT_PATH') or '/data').resolve()
        if not volume.is_dir() or not directory.is_relative_to(volume): raise HTTPException(503,'Облачный диск недоступен')
    lookup=getattr(request.app.state,'staff_verified_identities',None)
    if lookup:
        try:
            # Fresh trusted identity evidence on all staff authorization paths.
            user={**user,'_staff_verified_identities':lookup()}
        except Exception:
            raise HTTPException(503,'Проверка привязок аккаунтов недоступна') from None
    return domain.Store(directory/'personnel.sqlite3'),user

def is_root(user):
    if not domain.root(user): raise HTTPException(403,'Только владелец сайта')

def response(store,user):
    v=domain.view(store.read(),user)
    if v['root']: v.update(source_ready=source.configured(),writer_ready=writer.ready())
    return v

def handle_error(exc):
    if isinstance(exc,domain.Denied): raise HTTPException(403,str(exc)) from exc
    if isinstance(exc,domain.Conflict): raise HTTPException(409,str(exc)) from exc
    if isinstance(exc,(ValueError,TypeError,KeyError)): raise HTTPException(422,str(exc)) from exc
    raise HTTPException(503,'Операция недоступна; проверьте состояние источника') from exc

@router.get('')
def get(request:Request):
    db,user=context(request)
    if domain.root(user) and source.configured() and db.read()['revision']==0:
        try:
            data=source.read_snapshot()
            db.change(0,lambda s:domain.apply_sync(s,data,user,domain.digest(data)))
        except (ValueError,TypeError,KeyError):
            pass # no partial state; owner can retry with the explicit synchronization control
    return response(db,user)

@router.get('/online')
def get_online(request:Request,member_id:str,first:str,last:str):
    db,user=context(request);s=db.read();p=s['members'].get(member_id)
    if not p or not domain.can_read(s,user,p): raise HTTPException(403,'Нет доступа')
    try:return source.online(p['nick'],p['server'],first,last)
    except (ValueError,TypeError) as e:handle_error(e)

@router.get('/items/quote')
def quote_item(request:Request,response:Response,raw:str):
    # No store mutation, no generic price inference and no caller-selected
    # upstream; the authenticated selected server context is authoritative.
    db,user=context(request);is_root(user)
    response.headers['Cache-Control']='private, no-store'
    try:return shop.quote(request.state.server_context,raw)
    except (ValueError,TypeError,KeyError) as exc:handle_error(exc)

@router.post('/change')
def change(request:Request,payload:dict):
    db,user=context(request);op=payload.get('op');p=payload.get('value')
    if not isinstance(p,dict): raise HTTPException(422,'Некорректная операция')
    def save_item(s,u,v):
        is_root(u)
        old=s['items'].get(v.get('id'),{})
        kind=v.get('kind',old.get('kind','manual'))
        selected_quote=shop.quote(request.state.server_context,v.get('raw')) if kind=='nei' else None
        return domain.item(s,u,v,selected_quote)
    actions={'action':domain.action,'bind':domain.bind,'log':domain.edit_log,'request':domain.add_request,'review':domain.review_request,'item':save_item,'settings':lambda s,u,v:domain.configure(s,u,v,writer.ready())}
    if op not in actions: raise HTTPException(422,'Неизвестная операция')
    try:db.change(payload.get('revision'),lambda s:actions[op](s,user,p));return response(db,user)
    except (ValueError,TypeError,KeyError) as e:handle_error(e)

@router.get('/sync/preview')
def preview(request:Request):
    db,user=context(request);is_root(user);s=db.read()
    try:
        mode=s['settings']['mode']
        if mode=='site_only': raise ValueError('Связь с таблицей отключена')
        data=source.read_snapshot()
        return domain.sync_preview(s,data) if mode=='sheet_to_site' else writer.plan(s,data)
    except (ValueError,TypeError,KeyError) as e:handle_error(e)

@router.post('/sync/apply')
def sync(request:Request,payload:dict):
    db,user=context(request);is_root(user)
    try:
        # Do not even read from source in site-only mode.
        if db.read()['settings']['mode']=='site_only': raise ValueError('Связь с таблицей отключена')
        data=source.read_snapshot()
        def apply(s):
            mode=s['settings']['mode']
            if mode=='sheet_to_site': return domain.apply_sync(s,data,user,payload.get('hash'))
            if mode=='site_to_sheet':
                if payload.get('confirm_write') is not True: raise ValueError('Требуется отдельное подтверждение записи в оригинал')
                count=writer.write(s,data,payload.get('hash'));s['audit'].append({'event':'sheet_write','by':domain.actor(user),'at':domain.now(),'count':count});return count
            raise ValueError('Связь с таблицей отключена')
        db.change(payload.get('revision'),apply);return response(db,user)
    except Exception as e:handle_error(e)
