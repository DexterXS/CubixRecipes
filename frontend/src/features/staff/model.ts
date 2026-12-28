import type { Event, Member } from "./api";
export const roleOptions = [
  "Хелпер",
  "Мл.Модератор",
  "Модератор",
  "Ст.Модератор",
  "Мл.Админ",
  "Админ",
  "Ст.Админ",
  "Зам.Управляющего",
  "Управляющий",
];
export const actionLabels: Record<string, string> = {
  warn: "Выдать выговор",
  oral: "Выдать устник",
  unwarn: "Снять выговор",
  unoral: "Снять устник",
  plus: "Добавить +дни",
  minus: "Добавить −дни",
  credit: "Начислить DC",
  debit: "Списать DC",
  help: "Помощь",
  note: "Заметка",
  promote: "Повысить",
  dismiss: "Снять с состава",
};
export const reqLabels: Record<string, string> = {
  weekly: "Еженедельный отчёт",
  leave: "Отгул / отпуск",
  problem: "Проблема / иммунитет",
  resign: "ПСЖ",
  proof: "Доказательства",
  shop: "Проверка магазина",
  extra: "Проверка нового отдела",
  purchase: "Покупка за DC",
  promotion: "Запрос повышения",
};
export const fieldLabels: Record<string, string> = {
  role: "Должность",
  started: "Дата назначения",
  discipline: "Взыскания",
  warnings: "Выговоры",
  oral: "Устники",
  plus: "+Дни",
  minus: "−Дни",
  balance: "Dark Coin",
  logs: "Описания записей журнала",
  new: "Новый сотрудник",
  active: "В составе",
};
export const statusLabels: Record<string, string> = {
  pending: "На рассмотрении",
  approved: "Одобрено",
  rejected: "Отклонено",
};
export type Filters = {
  q: string;
  server: string;
  role: string;
  active: string;
  type: string;
  source: string;
  first: string;
  last: string;
  author: string;
  employee: string;
};
export const initialFilters: Filters = {
  q: "",
  server: "",
  role: "",
  active: "active",
  type: "",
  source: "",
  first: "",
  last: "",
  author: "",
  employee: "",
};
export const clean = (v: unknown) =>
  v === null || v === undefined
    ? "—"
    : typeof v === "boolean"
      ? v
        ? "Да"
        : "Нет"
      : String(v);
export function filterMembers(m: Member[], f: Filters) {
  const q = f.q.toLowerCase().trim();
  return m.filter(
    (p) =>
      (!q || `${p.nick} ${p.role}`.toLowerCase().includes(q)) &&
      (!f.server || p.server === f.server) &&
      (!f.role || p.role === f.role) &&
      (!f.active || p.active === (f.active === "active")),
  );
}
export function filterEvents(events: Event[], f: Filters, ids?: Set<string>) {
  const q = f.q.toLowerCase().trim(),
    a = f.author.toLowerCase().trim();
  return events
    .filter(
      (e) =>
        (!ids || (e.member_id !== null && ids.has(e.member_id))) &&
        (!q ||
          `${e.nick} ${e.kind} ${e.description} ${e.actor}`
            .toLowerCase()
            .includes(q)) &&
        (!a || e.actor.toLowerCase().includes(a)) &&
        (!f.employee ||
          (f.employee === "__unlinked"
            ? !e.member_id
            : e.nick.toLowerCase() === f.employee.toLowerCase())) &&
        (!f.type || e.kind === f.type) &&
        (!f.source || e.source === f.source) &&
        (!f.first || (!!e.day && e.day >= f.first)) &&
        (!f.last || (!!e.day && e.day <= f.last)),
    )
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) || b.date_label.localeCompare(a.date_label),
    );
}
export function dateRange(days: number) {
  const end = new Date(),
    start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  const fmt = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { first: fmt(start), last: fmt(end) };
}
export const hours = (ms: number) =>
  `${Math.floor(ms / 3600000)}ч ${Math.floor((ms % 3600000) / 60000)}м`;

// Group already authorized records for display only. All selection and mutations
// continue to use individual member ids. Compute conflicts before filters so a
// filtered-out profile cannot cause an ambiguous group to be joined.
export type RosterPerson = { key: string; members: Member[]; conflict: boolean };
export function groupRosterMembers(visible: readonly Member[], matching: readonly Member[] = visible): RosterPerson[] {
  const byNick = new Map<string, Member[]>();
  const normalizedNick = (p: Member) => p.nick.trim().toLowerCase();
  visible.forEach(p => {
    const key = normalizedNick(p);
    const group = byNick.get(key) || [];
    group.push(p);
    byNick.set(key, group);
  });
  const conflicts = new Map<string, boolean>();
  const separated = new Set<string>();
  for (const [nick, group] of byNick) {
    const emails = new Set(group.map(p => p.email?.trim().toLowerCase()).filter(Boolean));
    const conflict = group.some(p => !!p.binding_conflict) || emails.size > 1;
    conflicts.set(nick, conflict);
    if (!nick || conflict || new Set(group.map(p => p.server)).size !== group.length) separated.add(nick);
  }
  const groups = new Map<string, RosterPerson>();
  matching.forEach(p => {
    const nick = normalizedNick(p);
    const key = separated.has(nick) ? `profile:${p.id}` : p.roster_group || `nick:${nick}`;
    const group = groups.get(key) || {key, members: [], conflict: !!conflicts.get(nick)};
    group.members.push(p);
    groups.set(key, group);
  });
  return [...groups.values()];
}
