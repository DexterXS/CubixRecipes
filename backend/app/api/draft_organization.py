"""Server-scoped reversible organization of exact draft templates."""
from fastapi import APIRouter,HTTPException,Request
from app.api.schemas import DraftOrganizationRequest
from app.auth.permissions import user_has_permission

router=APIRouter(tags=['draft-organization'])


@router.patch('/api/recipe-drafts/templates/organization')
def organize_recipe_draft_templates(request:Request,payload:DraftOrganizationRequest):
    user=getattr(request.state,'auth_user',None)
    if not user:raise HTTPException(401,'Authentication required')
    if not user_has_permission(user,'templates:create'):raise HTTPException(403,'Draft management permission required')
    context=getattr(request.state,'server_context',None)
    if context is None:raise HTTPException(400,'Select server first')
    store=context.recipe_draft_store
    edit_all=user_has_permission(user,'templates:edit')
    view_all=edit_all or user_has_permission(user,'templates:view-all')
    try:
        visible={d['id'] for d in store.list_for_user(user['email'],view_all,strict=True,include_archived=True)}
        if any(ref.id not in visible for ref in payload.drafts):raise KeyError('Draft template not found')
        templates=store.organize([ref.model_dump() for ref in payload.drafts],user['email'],edit_all,payload.operation,payload.folder)
        return {'templates':templates}
    except KeyError as exc:raise HTTPException(404,'Draft template not found') from exc
    except PermissionError as exc:raise HTTPException(403,str(exc)) from exc
    except ValueError as exc:raise HTTPException(409,str(exc)) from exc
