import { AccessControlSettings, AuthMeResponse, AuthUser, UserRole } from '../../types';
import { apiPath, request } from './client';
import { isFirstPartyApp, usesFrontendProxy } from '../../config/runtime';

export async function getCurrentUser(): Promise<AuthMeResponse> {
  return request<AuthMeResponse>(apiPath('/auth/me'), {cache:'no-store'});
}

export function getGoogleLoginUrl(chooseAccount=false): string {
  const params = new URLSearchParams();
  if (chooseAccount) params.set('choose_account', 'true');
  if (isFirstPartyApp()) params.set('return_app', 'true');
  else if (usesFrontendProxy()) {
    params.set('return_front', 'true');
    if (!chooseAccount) params.set('recover_session', 'true');
  }
  return apiPath('/auth/google/start'+(params.size ? '?' + params.toString() : ''));
}

export async function logoutCurrentUser(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(apiPath('/auth/logout'), { method: 'POST' });
}

export async function listUsers(): Promise<{ users: AuthUser[] }> {
  return request<{ users: AuthUser[] }>(apiPath('/admin/users'));
}

export async function updateUserRole(userId: number, role: UserRole): Promise<{ ok: boolean; user: AuthUser }> {
  return request<{ ok: boolean; user: AuthUser }>(apiPath(`/admin/users/${userId}/role`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role })
  });
}

export async function getAccessControlSettings(): Promise<AccessControlSettings> {
  return request<AccessControlSettings>(apiPath('/admin/access'));
}

export async function updateAccessControlSettings(payload: AccessControlSettings): Promise<{ ok: boolean } & AccessControlSettings> {
  return request<{ ok: boolean } & AccessControlSettings>(apiPath('/admin/access'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export async function reviewNickname(userId:number,approve:boolean,role:UserRole,admit=false){return request(apiPath('/admin/users/'+userId+'/identity'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({approve,role,admit})});}

export async function listTaskAssignees():Promise<{users:AuthUser[]}>{return request(apiPath('/admin/tasks/assignees'));}
