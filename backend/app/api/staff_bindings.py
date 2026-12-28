"""Minimal root-only projection of accounts that have signed in."""
from fastapi import APIRouter, HTTPException, Request, Response


def make_staff_binding_router(auth):
    router = APIRouter(prefix='/api/personnel', tags=['personnel'])

    @router.get('/binding-accounts')
    def accounts(request: Request, response: Response):
        user = getattr(request.state, 'auth_user', None)
        if not user:
            raise HTTPException(401, 'Authentication required')
        if not user.get('is_root_admin'):
            raise HTTPException(403, 'Только владелец сайта')
        response.headers['Cache-Control'] = 'private, no-store'
        result = []
        try:
            for account in auth.list_users():
                if not account.last_login_at:
                    continue
                identity = account.identity or {}
                verified = identity.get('status') == 'verified'
                result.append({
                    'email': account.email,
                    'name': account.name,
                    'nickname': identity.get('nickname') if verified else None,
                    'server': identity.get('server') if verified else None,
                })
        except Exception:
            raise HTTPException(503, 'Список аккаунтов сейчас недоступен') from None
        return {'accounts': result}

    return router
