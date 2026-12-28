import type { UserRole } from "../types";
import { apiPath, request } from "../services/api/client";
import { ranks } from "./ranks";

export type AccessMode = "legacy" | "auto" | "manual";
export type Override = "allow" | "deny";
export type Overrides = Record<string, Override>;
export type ServerAccess = { role: UserRole; overrides: Overrides };
export type PermissionEntry = { key: string; label: string; scope: "global" | "server"; critical: boolean; tab?: string };
export type EffectiveAccess = {
  role: UserRole; permissions: string[]; status: string;
  roster?: { nick: string; server: string; role: string; source: string } | null;
};
export type AccessDraft = {
  revision: number; mode: AccessMode; servers: Record<string, ServerAccess>; global: { overrides: Overrides };
};
export type AccessView = AccessDraft & {
  server_labels: Record<string, string>;
  permissions: PermissionEntry[];
  current: Record<string, EffectiveAccess>;
  audit: { at: string; by: string; revision: number; mode: AccessMode }[];
  whitelist_allowed?: boolean;
};
export type AccessPreview = {
  before: Record<string, EffectiveAccess>;
  after: Record<string, EffectiveAccess>;
  added: Record<string, string[]>;
  removed: Record<string, string[]>;
  preview_hash: string;
  whitelist_before?: boolean;
  whitelist_after?: boolean;
};
export const modeLabels: Record<AccessMode, string> = {
  legacy: "Старый режим",
  auto: "По игровому составу",
  manual: "Ручной доступ",
};
export const modeDescription: Record<AccessMode, string> = {
  legacy: "Сохраняет прежние права аккаунта. Разделение по серверам и персональные исключения выключены.",
  auto: "Звание определяется отдельно по подтверждённому нику и игровому составу сервера. Общие и критические права задаются явно.",
  manual: "Для каждого сервера задайте базовое звание и исключения. Критические права предоставляются только явно.",
};
const jsonHeaders = { "Content-Type": "application/json" };
const accessPath = (userId: number) => apiPath(`/admin/account-access/${userId}`);
export const getAccountAccess = (userId: number) => request<AccessView>(accessPath(userId), {cache: "no-store"});
export const previewAccountAccess = (userId: number, draft: AccessDraft) =>
  request<AccessPreview>(accessPath(userId) + "/preview", { method: "POST", headers: jsonHeaders, body: JSON.stringify(draft) });
export const saveAccountAccess = (userId: number, draft: AccessDraft, previewHash: string) =>
  request<AccessView>(accessPath(userId), { method: "PUT", headers: jsonHeaders, body: JSON.stringify({ ...draft, preview_hash: previewHash, confirm: true }) });
export function serverIds(view: AccessView) {
  return [...new Set([...Object.keys(view.server_labels), ...Object.keys(view.current), ...Object.keys(view.servers)])];
}
export function serverName(view: AccessView, id: string) { return view.server_labels[id] || id; }
export function rankName(role: string | null | undefined) { return role ? ranks[role as UserRole] || role : "—"; }
export function copyDraft(view: AccessView): AccessDraft {
  return {
    revision: view.revision,
    mode: view.mode,
    servers: Object.fromEntries(serverIds(view).map((id) => [id, {
      role: view.servers[id]?.role ?? view.current[id]?.role ?? "default",
      overrides: { ...view.servers[id]?.overrides },
    }])),
    global: { overrides: { ...view.global.overrides } },
  };
}
/** Legacy ignores overrides. Do not retain non-applicable overrides when explicitly returning to it. */
export function payloadFor(draft: AccessDraft): AccessDraft {
  if (draft.mode !== "legacy") return draft;
  return { ...draft, servers: {}, global: { overrides: {} } };
}
function sortedOverrides(overrides: Overrides) {
  return Object.fromEntries(Object.entries(overrides).sort(([a], [b]) => a.localeCompare(b)));
}
export function equalDraft(a: AccessDraft, b: AccessDraft) {
  const canonical = (draft: AccessDraft) => {
    const p = payloadFor(draft);
    return JSON.stringify({
      revision: p.revision, mode: p.mode,
      servers: Object.fromEntries(Object.entries(p.servers).sort(([a], [b]) => a.localeCompare(b))
        .map(([id, value]) => [id, { role: value.role, overrides: sortedOverrides(value.overrides) }])),
      global: { overrides: sortedOverrides(p.global.overrides) },
    });
  };
  return canonical(a) === canonical(b);
}
export function withOverride(original: Overrides, permission: string, value: "" | Override): Overrides {
  const next = { ...original };
  if (value) next[permission] = value;
  else delete next[permission];
  return next;
}
export function permissionName(view: AccessView, key: string) {
  return view.permissions.find((p) => p.key === key)?.label ?? key;
}
