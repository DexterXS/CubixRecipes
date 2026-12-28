import type {AuthUser, UserRole} from '../types';

const roles=new Set<UserRole>(['default','helper','junior_moderator','moderator','senior_moderator','junior_admin','admin','senior_admin','deputy_manager','manager']);
const restrictedStatuses=new Set(['unresolved','conflict','pending','invalid','legacy']);

/** Legacy sessions and the site owner retain their original unscoped behaviour. */
export function hasScopedAccess(user: AuthUser): boolean {
  return !user.is_root_admin && user.access_mode != null && user.access_mode !== 'legacy';
}

/**
 * This projection is performed before *any* server workspace renders. Only the
 * selected server's fresh, authenticated record participates. Never use global
 * rank fallback, merge permission arrays or expose other server grants to App.
 */
export function projectServerUser(user: AuthUser, serverId: string): AuthUser | null {
  if (!hasScopedAccess(user)) return user;
  if (user.access_mode !== 'auto' && user.access_mode !== 'manual') return null;
  const map=user.server_access;
  if (!map || !Object.prototype.hasOwnProperty.call(map, serverId)) return null;
  const entry=map[serverId];
  if (!entry || !roles.has(entry.role) || !Array.isArray(entry.permissions) ||
      !entry.permissions.every(p=>typeof p==='string')) return null;
  const granted=entry.status==='auto'||entry.status==='manual';
  if (!granted && !restrictedStatuses.has(entry.status)) return null;
  const {server_access: _unused, ...account}=user;
  return {...account, access_server:serverId,
    role:granted?entry.role:'default',
    permissions:granted?[...new Set(entry.permissions)]:entry.permissions.includes('view')?['view']:[]};
}

/** Selected grants only: changes on another server need not reset live drafts. */
export function selectedGrantFingerprint(user: AuthUser, serverId: string | null): string {
  if(!hasScopedAccess(user))return JSON.stringify([user.access_mode??'legacy',user.role,user.is_root_admin,user.permissions]);
  if(!serverId)return JSON.stringify([user.access_mode,'no-server']);
  const projected=projectServerUser(user,serverId);
  return JSON.stringify([user.access_mode,serverId,projected?.role,
    projected?.permissions?.slice().sort(),user.server_access?.[serverId]?.status]);
}
