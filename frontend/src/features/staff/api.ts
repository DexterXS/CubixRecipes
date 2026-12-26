import { apiPath, buildRequestHeaders } from "../../services/api/client";
export type Member = {
  id: string;
  nick: string;
  server: string;
  role: string;
  source_role: string;
  started: string;
  warnings: number;
  oral: number;
  plus: number | null;
  minus: number | null;
  balance: number;
  active: boolean;
  email?: string;
  manager?: boolean;
  promotion_date: string | null;
  review_removal: boolean;
};
export type Event = {
  id: string;
  member_id: string | null;
  nick: string;
  day: string;
  date_label: string;
  kind: string;
  description: string;
  actor: string;
  source: string;
  number?: string;
};
export type StaffRequest = {
  id: string;
  member_id: string;
  kind: string;
  description: string;
  status: string;
  created: string;
  decision: string;
};
export type Item = {
  id: string;
  name: string;
  reference: string;
  price: number;
  active: boolean;
};
export const writeFields = [
  "role",
  "started",
  "discipline",
  "plus",
  "minus",
  "balance",
  "logs",
] as const;
export type Settings = {
  mode: "sheet_to_site" | "site_to_sheet" | "site_only";
  write: Record<(typeof writeFields)[number], boolean>;
};
export type Data = {
  revision: number;
  root: boolean;
  permissions?: string[]|null;
  managed_servers: string[];
  own: string[];
  members: Member[];
  events: Event[];
  requests: StaffRequest[];
  items: Item[];
  settings: Settings | null;
  sync: { at: string; members: number; logs: number; changes: number } | null;
  source_ready?: boolean;
  writer_ready?: boolean;
  audit_count?: number;
};
export type Difference = {
  id?: string;
  nick?: string;
  member?: string;
  server?: string;
  range?: string;
  field: string;
  before: unknown;
  after: unknown;
};
export type Preview = {
  revision: number;
  hash: string;
  changes: Difference[];
  member_count?: number;
  log_count?: number;
  new_logs?: number;
};
export type Online = { day: string; ms: number };
// Personnel payloads must not enter the application's generic request debug logger.
async function call<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(apiPath("/personnel" + path), {
    credentials: "include",
    cache: "no-store",
    method,
    headers: buildRequestHeaders({ "Content-Type": "application/json" }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(
      typeof e.detail === "string" ? e.detail : `HTTP ${r.status}`,
    );
  }
  return r.json();
}
export const load = () => call<Data>();
export const mutate = (revision: number, op: string, value: unknown) =>
  call<Data>("/change", "POST", { revision, op, value });
export const preview = () => call<Preview>("/sync/preview");
export const apply = (p: Preview, confirm_write = false) =>
  call<Data>("/sync/apply", "POST", {
    revision: p.revision,
    hash: p.hash,
    confirm_write,
  });
export const online = (member_id: string, first: string, last: string) =>
  call<Online[]>("/online?" + new URLSearchParams({ member_id, first, last }));

export function allows(data:Data,permission:string){return data.root||data.permissions==null||data.permissions.includes(permission);}
export function actionPermission(kind:string){return ({warn:'staff:discipline',oral:'staff:discipline',unwarn:'staff:discipline',unoral:'staff:discipline',plus:'staff:days',minus:'staff:days',credit:'staff:balance',debit:'staff:balance',help:'staff:logs',note:'staff:logs',promote:'staff:promote',dismiss:'staff:promote'} as Record<string,string>)[kind]||'staff:manage';}
