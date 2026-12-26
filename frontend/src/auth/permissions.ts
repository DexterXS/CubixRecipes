import { AuthUser } from '../types';

const rolePermissions: Partial<Record<AuthUser['role'], Set<string>>> = {
  admin: new Set(['view', 'files:add', 'files:download', 'files:manage', 'mod-icons:manage', 'prices:manage', 'recipes:edit', 'templates:create', 'templates:edit', 'nei-favorites:manage', 'tasks:manage', 'roles:manage', 'settings:manage', 'debug:manage']),
  moderator: new Set(['view', 'templates:create', 'nei-favorites:manage']),
  default: new Set(['view'])
};

export function can(user: AuthUser | null | undefined, permission: string): boolean {
  if (!user) return false;
  if (user.is_root_admin) return true;
  if (user.permissions) return user.permissions.includes(permission);
  if(permission.startsWith('tab:')) {
    const tab=permission.slice(4);
    if(['editor','itemdb','entities','staff'].includes(tab))return true;
    if(['recipe','bestiary','commands'].includes(tab))return user.role!=='default';
    return user.role==='admin';
  }
  if(permission==='machines:edit'||permission==='commands:edit'||permission==='resources:edit'||permission==='auctions:edit')return user.role==='admin';
  if(permission==='bestiary:edit'||permission==='mcp:use')return user.role!=='default';
  return rolePermissions[user.role]?.has(permission) ?? false;
}
