import { useEffect, useState } from "react";
import type { Member, Event } from "./api";
import { clean, dateRange } from "./model";
import type { Filters } from "./model";
const limit = 30;
export function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (s: string) => void;
  options: string[];
  label: string;
}) {
  return (
    <label className="st-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Все</option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function Dates({ f, set }: { f: Filters; set: (v: Filters) => void }) {
  return (
    <div className="st-dates">
      <div className="st-chips">
        {[7, 30, 90].map((n) => (
          <button
            type="button"
            key={n}
            onClick={() => set({ ...f, ...dateRange(n) })}
          >
            {n} дн.
          </button>
        ))}
        <button
          type="button"
          onClick={() => set({ ...f, first: "", last: "" })}
        >
          Всё время
        </button>
      </div>
      <label className="st-field">
        <span>С</span>
        <input
          aria-label="Начало периода"
          type="date"
          value={f.first}
          onChange={(e) => set({ ...f, first: e.target.value })}
        />
      </label>
      <label className="st-field">
        <span>По</span>
        <input
          aria-label="Конец периода"
          type="date"
          value={f.last}
          onChange={(e) => set({ ...f, last: e.target.value })}
        />
      </label>
    </div>
  );
}
export function Avatar({ p }: { p: Member }) {
  return (
    <span
      className={"st-avatar " + (p.server === "HiTech-Mobile" ? "mobile" : "")}
    >
      {p.nick.slice(0, 2).toUpperCase()}
    </span>
  );
}
export function Kpi({
  label,
  value,
  extra,
}: {
  label: string;
  value: unknown;
  extra?: string;
}) {
  return (
    <div className="st-kpi">
      <span>{label}</span>
      <strong>{clean(value)}</strong>
      {extra && <small>{extra}</small>}
    </div>
  );
}
export function Timeline({
  events,
  onEdit,
  editable,
}: {
  events: Event[];
  onEdit: (e: Event) => void;
  editable: boolean;
}) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [events]);
  return (
    <div className="st-timeline">
      {events.slice(0, page * limit).map((e) => (
        <article key={e.id} className="st-event">
          <i />
          <div>
            <div className="st-event-head">
              <strong>{e.kind}</strong>
              <time>{e.day || e.date_label || "Без даты"}</time>
            </div>
            <p>{e.description || "—"}</p>
            <small>
              {e.nick} · {e.actor || "—"} ·{" "}
              <span className="st-source">
                {e.source === "sheet"
                  ? "Таблица"
                  : e.source === "sync"
                    ? "Сверка"
                    : "Сайт"}
              </span>
            </small>
            {editable && e.source !== "sync" && (
              <button className="st-link" onClick={() => onEdit(e)}>
                Исправить
              </button>
            )}
          </div>
        </article>
      ))}
      {events.length === 0 && (
        <div className="st-empty">Нет записей за выбранный период</div>
      )}
      {events.length > page * limit && (
        <button onClick={() => setPage(page + 1)}>
          Показать ещё {Math.min(limit, events.length - page * limit)}
        </button>
      )}
    </div>
  );
}
