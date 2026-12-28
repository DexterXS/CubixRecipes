"""Owner-only access-policy preview, revision-safe commit and audit."""
from fastapi import APIRouter, HTTPException, Request, Response
import hashlib
from app.auth import hybrid_access


def make_account_access_router(auth, server_manager, admin_dir, access_store):
    router=APIRouter(prefix='/api/admin/account-access',tags=['account-access'])

    def actor(request,response):
        user=getattr(request.state,'auth_user',None)
        if not user:raise HTTPException(401,'Authentication required')
        if not user.get('is_root_admin'):raise HTTPException(403,'Только владелец сайта')
        response.headers['Cache-Control']='private, no-store'
        return user

    def context(user_id):
        account=auth.get_user(user_id)
        if account is None:raise HTTPException(404,'Аккаунт не найден')
        if account.is_root_admin:raise HTTPException(403,'Права владельца не меняются')
        labels={s['id']:s.get('name',s['id']) for s in server_manager.servers}
        try:roster=hybrid_access.read_roster(admin_dir)
        except Exception:raise HTTPException(503,'Состав временно недоступен') from None
        return account.as_dict(),labels,roster

    def require_eligible(user):
        if (user.get('identity') or {}).get('status') not in ('legacy','verified'):
            raise HTTPException(422,'Сначала подтвердите игровой ник аккаунта.')

    def safe(fn):
        try:return fn()
        except ValueError as exc:raise HTTPException(422,str(exc)) from None
        except RuntimeError as exc:raise HTTPException(409,str(exc)) from None
        except Exception:raise HTTPException(503,'Настройки доступа временно недоступны') from None

    def access_allowed(user,mode):
        return access_store.is_allowed({**user,'access_mode':mode})

    def inspection(db,user,labels,roster):
        data=hybrid_access.view(db,user,labels,roster)
        data['whitelist_allowed']=access_allowed(user,data['mode'])
        return data

    def preview_with_admission(db,user,payload,labels,roster):
        result=hybrid_access.preview(db,user,payload,list(labels),roster)
        result['whitelist_before']=access_allowed(user,user.get('access_mode') or 'legacy')
        result['whitelist_after']=access_allowed(user,payload.get('mode'))
        internal=result['preview_hash']
        result['preview_hash']=hashlib.sha256(f"{internal}:{result['whitelist_before']}:{result['whitelist_after']}".encode()).hexdigest()
        return result,internal

    @router.get('/{user_id}')
    def get(user_id:int,request:Request,response:Response):
        actor(request,response)
        user,labels,roster=context(user_id)
        with auth._require_session_factory()() as db:
            return safe(lambda:inspection(db,user,labels,roster))

    @router.post('/{user_id}/preview')
    def preview(user_id:int,request:Request,response:Response,payload:dict):
        actor(request,response)
        user,labels,roster=context(user_id)
        require_eligible(user)
        with auth._require_session_factory()() as db:
            return safe(lambda:preview_with_admission(db,user,payload,labels,roster)[0])

    @router.put('/{user_id}')
    def save(user_id:int,request:Request,response:Response,payload:dict):
        owner=actor(request,response)
        user,labels,roster=context(user_id)
        require_eligible(user)
        with auth._require_session_factory()() as db:
            result,internal=safe(lambda:preview_with_admission(db,user,payload,labels,roster))
            if payload.get('preview_hash')!=result['preview_hash']:
                raise HTTPException(409,'Предпросмотр или состояние whitelist изменились. Проверьте снова.')
            safe(lambda:hybrid_access.save(db,user,{**payload,'preview_hash':internal},list(labels),roster,owner['email']))
            return safe(lambda:inspection(db,user,labels,roster))

    return router
