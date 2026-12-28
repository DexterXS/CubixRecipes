import * as api from "./api";
import type { Data, Item, Member, StaffRequest } from "./api";
import { reqLabels, roleOptions } from "./model";

export type DetailField = {
  key: string;
  label: string;
  type: "date" | "text" | "textarea";
  placeholder?: string;
};
type RequestDefinition = {
  intro: string;
  description: string;
  placeholder: string;
  fields?: readonly DetailField[];
};
const period: readonly DetailField[] = [
  { key: "period_start", label: "Начало периода", type: "date" },
  { key: "period_end", label: "Конец периода", type: "date" },
];
const evidence: DetailField = {
  key: "evidence_links",
  label: "Ссылки / сведения о доказательствах",
  type: "textarea",
  placeholder: "Ссылки на скриншоты, видео или другие материалы",
};
export const requestDefinitions: Record<string, RequestDefinition> = {
  weekly: {
    intro: "Расскажите о работе за неделю: что выполнено, какие задачи или проблемы остались.",
    description: "Отчёт о работе",
    placeholder: "Выполненные задачи и результаты за неделю",
    fields: period,
  },
  leave: {
    intro: "Укажите желаемый период отсутствия и объясните причину. Руководитель рассматривает заявку вручную.",
    description: "Причина отсутствия",
    placeholder: "Причина, когда сможете вернуться",
    fields: period,
  },
  problem: {
    intro: "Опишите возникшую проблему или основание для иммунитета. Укажите обстоятельства и что нужно решить.",
    description: "Описание проблемы / основание",
    placeholder: "Что произошло, почему нужна помощь или иммунитет",
    fields: [{ key: "incident_date", label: "Дата события", type: "date" }, evidence],
  },
  resign: {
    intro: "Укажите причину ухода по собственному желанию и желаемую дату. Отправка заявки сама по себе не снимает вас с состава.",
    description: "Причина ухода",
    placeholder: "Кратко опишите причину",
    fields: [{ key: "effective_date", label: "Желаемая дата ухода", type: "date" }],
  },
  proof: {
    intro: "Укажите игрока, пункт правил и обстоятельства нарушения. При необходимости добавьте ссылки на доказательства.",
    description: "Описание нарушения",
    placeholder: "Что случилось и какие материалы подтверждают событие",
    fields: [
      { key: "player_nick", label: "Ник игрока", type: "text" },
      { key: "rule_point", label: "Пункт правил", type: "text" },
      evidence,
    ],
  },
  shop: {
    intro: "Укажите проверяемый магазин, выполненные проверки и найденные нарушения. Начисление DC возможно только после ручного одобрения.",
    description: "Результаты проверки",
    placeholder: "Что проверено, результат, замечания",
    fields: [{ key: "shop_name", label: "Магазин / владелец", type: "text" }, evidence],
  },
  extra: {
    intro: "Укажите проверенный отдел, объём работы и результат. Решение и возможное начисление DC остаются за руководителем.",
    description: "Результаты проверки отдела",
    placeholder: "Что проверено, результат, замечания",
    fields: [{ key: "section_name", label: "Название отдела", type: "text" }, evidence],
  },
  purchase: {
    intro: "Выберите доступную позицию, количество и комментарий. Цена рассчитывается по каталогу; DC списываются только после ручного одобрения. Сайт не выдаёт предметы в игре.",
    description: "Комментарий к покупке",
    placeholder: "Уточните, что требуется при одобрении",
  },
  promotion: {
    intro: "Опишите, почему готовы к повышению. Расчётная дата из досье носит информационный характер, решение принимается вручную.",
    description: "Обоснование повышения",
    placeholder: "Результаты работы, опыт и аргументы",
    fields: [{ key: "desired_role", label: "Желаемая должность", type: "text" }],
  },
};
export const requestKinds = Object.keys(reqLabels).filter((kind) => kind in requestDefinitions);
export const managerRole = (role: string) => roleOptions.slice(5).includes(role);
const normalizeServer = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

export function activeOwn(data: Data): Member[] {
  return data.members.filter((m) => data.own.includes(m.id) && m.active);
}
export function requestProfiles(data: Data): Member[] {
  return activeOwn(data).filter(m=>api.allows(data,"staff:request",m.server));
}
export function selectOwn(data: Data, memberId: unknown) {
  return requestProfiles(data).find((m) => m.id === memberId);
}
type RequestItem = Item & { server_id?: string | null; kind?: string };
export function itemsFor(data: Data, m: Member): RequestItem[] {
  return data.items.filter((item: RequestItem) =>
    item.active && (!item.server_id || normalizeServer(String(item.server_id)) === normalizeServer(m.server))
  );
}
export const MAX_DC = 1_000_000_000_000;
/** Match backend Decimal(str(price)) rather than rounding a binary float product. */
function exactTotal(price:number,quantity:number) {
  if (!Number.isFinite(price) || price<=0 || !Number.isSafeInteger(quantity) || quantity<1) return null;
  const match=price.toString().match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i);
  if (!match) return null;
  let digits=BigInt(match[1]+(match[2]||""))*BigInt(quantity);
  let scale=(match[2]?.length||0)-Number(match[3]||0);
  if (scale<0) {digits*=10n**BigInt(-scale);scale=0;}
  while (scale>0&&digits%10n===0n) {digits/=10n;scale--;}
  const raw=digits.toString().padStart(scale+1,"0");
  const decimal=scale ? raw.slice(0,-scale)+"."+raw.slice(-scale) : raw;
  return {whole:scale===0,decimal,value:Number(decimal)};
}
export const dcTotal = (price:number,quantity:number) => exactTotal(price,quantity)?.value ?? NaN;
export const dcTotalIsWhole = (price:number,quantity:number) => exactTotal(price,quantity)?.whole===true;
export const dcTotalLabel = (price:number,quantity:number) => exactTotal(price,quantity)?.decimal.replace(".",",") ?? "—";
export const isService = (item: RequestItem) => ["kitstart", "battlepass", "premium", "premium_plus"].includes(String(item.kind ?? ""));
export function purchaseUnavailable(data: Data, m: Member): string {
  if (managerRole(m.role)) return "Для этой должности расчёты Dark Coin не предусмотрены.";
  const items = itemsFor(data, m);
  if (!items.length) return "В вашем серверном каталоге пока нет доступных позиций.";
  // The server only accepts whole-DC totals and at most 64 items (services = 1).
  if (!items.some((i) => {
    const cap = isService(i) ? 1 : 64;
    for (let count = 1; count <= cap && dcTotal(i.price,count) <= m.balance; count++) {
      if (dcTotalIsWhole(i.price,count) && dcTotal(i.price,count) > 0 && dcTotal(i.price,count)<=MAX_DC) return true;
    }
    return false;
  })) return "Нет позиций, доступных по текущему балансу и условиям оплаты в целых DC.";
  return "";
}

export function detailValues(value: Record<string, unknown>, kind: string): Record<string, string> {
  const raw = value.details && typeof value.details === "object" ? value.details as Record<string, unknown> : {};
  return Object.fromEntries((requestDefinitions[kind]?.fields || [])
    .map(({ key }) => [key, typeof raw[key] === "string" ? raw[key].trim() : ""] as const)
    .filter(([, val]) => val));
}
const validDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v + "T00:00:00Z"))
  && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;

export function requestError(data: Data | null, v: Record<string, unknown>): string {
  if (!data) return "Нет права отправлять заявки.";
  const m = activeOwn(data).find(p=>p.id===v.member_id);
  if (!m) return "Выберите активный привязанный профиль сотрудника.";
  if (!api.allows(data,"staff:request",m.server)) return "Нет права отправлять заявки.";
  const kind = String(v.kind || "");
  if (!requestDefinitions[kind]) return "Выберите тип заявки.";
  const desc = String(v.description || "").trim();
  if (!desc || desc.length > 4000) return "Введите описание (до 4000 символов).";
  const details = detailValues(v, kind);
  for (const field of requestDefinitions[kind].fields || []) {
    const val = details[field.key];
    if (!val) continue;
    if (field.type === "date" && !validDate(val)) return "Проверьте указанные даты.";
    if (field.type !== "date" && val.length > (field.type === "textarea" ? 1500 : 200)) return "Дополнительное поле слишком длинное.";
  }
  if (details.period_start && details.period_end && details.period_end < details.period_start)
    return "Конец периода не может быть раньше начала.";
  if (kind === "purchase") {
    const unavailable = purchaseUnavailable(data, m);
    if (unavailable) return unavailable;
    const item = itemsFor(data, m).find((x) => x.id === v.item_id);
    if (!item) return "Выберите доступную позицию каталога.";
    const q = Number(v.quantity ?? 1);
    if (!Number.isInteger(q) || q < 1 || q > (isService(item) ? 1 : 64)) return "Проверьте количество.";
    const cost = dcTotal(item.price, q);
    if (!dcTotalIsWhole(item.price,q) || cost < 1) return "Итоговая стоимость должна быть в целых DC. Измените количество.";
    if (cost > MAX_DC) return "Сумма заявки слишком большая.";
    if (cost > m.balance) return "Недостаточно Dark Coin.";
  }
  return "";
}

export function requestPayload(v: Record<string, unknown>) {
  const kind = String(v.kind || "");
  return {
    member_id: v.member_id,
    kind,
    description: String(v.description || "").trim(),
    details: detailValues(v, kind),
    ...(kind === "purchase" ? { item_id: v.item_id, quantity: Number(v.quantity ?? 1) } : {}),
  };
}
export function canReview(data: Data, r: StaffRequest): boolean {
  const m = data.members.find((p) => p.id === r.member_id);
  return (
    r.status === "pending" && api.allows(data, "staff:review", m?.server) &&
    (data.root || !!m && !data.own.includes(m.id) && data.managed_servers.includes(m.server))
  );
}
export function cannotApprove(data: Data, r: StaffRequest): string {
  if (!canReview(data, r)) return "Нет права рассматривать эту заявку.";
  if (["purchase", "shop", "extra"].includes(r.kind) && !api.allows(data, "staff:balance", data.members.find(m=>m.id===r.member_id)?.server))
    return "Для одобрения этой заявки нужно право изменения баланса.";
  if (r.kind === "purchase") {
    const m = data.members.find((p) => p.id === r.member_id);
    const cost = (r as StaffRequest & {cost_dc?: number}).cost_dc;
    if (m && managerRole(m.role)) return "Для этой должности расчёты Dark Coin не предусмотрены.";
    if (typeof cost === "number" && m && m.balance < cost)
      return "У сотрудника недостаточно DC для оплаты.";
  }
  return "";
}

export function requestDetailEntries(r: StaffRequest): [string, string][] {
  const d = (r as StaffRequest & { details?: Record<string, string> }).details || {};
  const labels = Object.fromEntries((requestDefinitions[r.kind]?.fields || []).map(field => [field.key,field.label]));
  return Object.entries(d).filter(([k, v]) => !!labels[k] && typeof v === "string" && !!v).map(([k, v]) => [labels[k],v]);
}
