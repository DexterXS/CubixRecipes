from __future__ import annotations

import os
from typing import Literal

ROLE_ADMIN = 'admin'
ROLE_MODERATOR = 'moderator'
ROLE_DEFAULT = 'default'
ROOT_ADMIN_EMAIL = os.environ.get('ROOT_ADMIN_EMAIL', 'root.user76@gmail.com').strip().lower()

from app.auth.ranks import RANKS, DEFAULTS, ALL, permissions_for
RoleName = str
ROLE_PERMISSIONS = {r: set(p) for r,p in DEFAULTS.items()}
# Fallback for old service/test objects without a server-issued grant list.
ROLE_PERMISSIONS['admin'] |= {'roles:manage'}

def normalize_email(email: str | None) -> str:
    return (email or '').strip().lower()


def is_root_admin_email(email: str | None) -> bool:
    return normalize_email(email) == ROOT_ADMIN_EMAIL


def normalize_role(role: str | None, email: str | None = None) -> RoleName:
    if is_root_admin_email(email):
        return ROLE_ADMIN
    return role if role in RANKS else ROLE_DEFAULT


def role_has_permission(role: str | None, permission: str, email: str | None = None) -> bool:
    if is_root_admin_email(email): return permission in ALL
    return permission in ROLE_PERMISSIONS.get(normalize_role(role,email), set())


def user_has_permission(user: dict, permission: str) -> bool:
    if is_root_admin_email(user.get('email')) or user.get('is_root_admin'): return True
    grants=user.get('permissions')
    if grants is not None: return permission in grants
    return role_has_permission(user.get('role'),permission,user.get('email'))


def permission_for_request(method: str, path: str) -> str:
    read = method.upper() == 'GET'
    if path == '/api/nicks/settings':return 'settings:manage'
    if path == '/api/nicks/export.txt':return 'nicks:export'
    if path == '/api/nicks':return 'tab:nicks'
    if path == '/api/auth/identity': return 'identity:claim'
    if path.startswith(('/api/admin/users','/api/admin/access','/api/admin/rank-policy','/api/admin/admission-policy')): return 'roles:manage'
    if path.startswith('/api/personnel'): return 'tab:staff'
    if path.startswith('/api/admin/auction-planner'): return 'tab:auctions' if read else 'auctions:edit'
    if path == '/api/admin/tasks/assignees':return 'tasks:manage'
    if path.startswith('/api/admin/tasks'): return 'tab:tasks' if read else 'tasks:manage'
    if path.startswith('/api/nei3d/') and read: return 'view'
    if path.startswith(('/api/admin/nei3d','/api/admin/mod-icons','/api/admin/itempanel','/api/admin/item-case-aliases','/api/admin/atlas','/api/admin/oredict')) or path.startswith('/api/atlas/v2/revisions/') and not read: return 'mod-icons:manage'
    if path.startswith(('/api/admin/mod-replacement','/api/admin/cubixcraft-variants')): return 'recipes:edit'
    if path.startswith(('/api/admin/item-prices','/api/admin/manual-item-prices')): return 'prices:manage'
    if path.startswith('/api/admin/zs-cloud'):
        return ('files:download' if '/download' in path else 'tab:cloud') if read else 'files:manage'
    if path.startswith('/api/nei/favorites'): return 'nei-favorites:manage'
    if path.startswith('/api/resource-catalog'): return 'tab:itemdb' if read else 'resources:edit'
    if path == '/api/item-intelligence/import-prices':return 'prices:manage'
    if path.startswith('/api/item-intelligence'): return 'tab:itemdb' if read else 'resources:edit'
    if path == '/api/machines' or path.startswith('/api/machines/'): return 'tab:machines' if read else 'machines:edit'
    if path == '/api/command-reference': return 'tab:commands' if read else 'commands:edit'
    if path == '/api/recipe-save-presets': return 'view' if read else 'files:add'
    if path.startswith('/api/bestiary-drafts'): return 'tab:bestiary' if read else 'bestiary:edit'
    if path == '/api/recipe-drafts/preferences': return 'view' if read else 'templates:create'
    if path.startswith('/api/recipe-drafts/templates'):
        if path.endswith('/export'):return 'files:download'
        return 'tab:recipe' if read else 'templates:create'
    if path == '/api/recipes/create': return 'templates:create'
    if path in {'/api/recipes/save-as','/api/zs/files/create'}: return 'files:add'
    if path.startswith('/api/recipes/') and method.upper() in {'PUT','PATCH','DELETE'}:return 'recipes:edit'
    if path.startswith('/api/recipes/') or path.startswith('/api/server-recipes'):return 'tab:editor'
    if path.startswith('/api/settings/project'): return 'view' if read else 'settings:manage'
    if path.startswith('/api/debug/') or path.startswith('/api/index/'): return 'debug:manage'
    if path.startswith('/api/mcp/keys'):return 'mcp:use'
    if path.startswith('/api/items/custom'):return 'view' if read else 'templates:create'
    if path.startswith('/api/servers'): return 'view' if read else 'roles:manage'
    if path.startswith('/api/admin/'):return 'roles:manage'
    if read or path in {'/api/parse','/api/recipes/search','/api/recipes/uses','/api/recipes/search-batch','/api/items/resolve'}:return 'view'
    return 'roles:manage'


# Exclusive tab rights also gate the corresponding mutation. Shared inventory,
# search and image APIs remain usable by other visible tabs.
def required_tab(path,permission):
    if path.startswith('/api/admin/zs-cloud') and permission=='files:download':return 'tab:cloud'
    if path.startswith('/api/recipe-drafts/templates') and permission=='files:download':return 'tab:recipe'
    if path == '/api/nicks/settings':return 'tab:technical'
    mapping={'nicks:export':'nicks','machines:edit':'machines','commands:edit':'commands','bestiary:edit':'bestiary','auctions:edit':'auctions','tasks:manage':'tasks','resources:edit':'itemdb','files:manage':'cloud','mod-icons:manage':'technical','debug:manage':'technical','mcp:use':'technical'}
    return 'tab:'+mapping[permission] if permission in mapping else None
