import { useId, useState } from "react";
import type { Data } from "./api";
import { roleOptions } from "./model";
import type { Filters } from "./model";
import { Select, Dates } from "./StaffControls";
export function StaffFilters({
  tab,
  data,
  f,
  setF,
  sort,
  setSort,
}: {
  tab: string;
  data: Data | null;
  f: Filters;
  setF: (v: Filters) => void;
  sort: string;
  setSort: (v: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const fieldsId = useId();
  const activeCount = [
    !!f.server,
    !!f.role,
    ...(tab === "roster"
      ? [f.active !== "active", sort !== "role"]
      : [!!f.employee, !!f.type, !!f.source, !!f.author, !!(f.first || f.last)]),
  ].filter(Boolean).length;
  return (
    <div className="st-filters st-page-filters">
      <div className="st-filter-toolbar">
      <label className="st-field st-search">
        <span>Поиск</span>
        <input
          placeholder={
            tab === "roster" ? "Ник или должность" : "Ник, действие, текст…"
          }
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
      </label>
      <button
        type="button"
        className="st-filter-toggle"
        aria-expanded={expanded}
        aria-controls={fieldsId}
        onClick={() => setExpanded(!expanded)}
      >
        Фильтры{activeCount > 0 && <span className="st-filter-count">{activeCount}</span>}
        <span className="st-filter-caret" aria-hidden="true">{expanded ? "⌃" : "⌄"}</span>
      </button>
      </div>
      <div id={fieldsId} className={`st-filter-options ${expanded ? "is-open" : ""}`}>
      <Select
        label="Сервер"
        value={f.server}
        onChange={(server) => setF({ ...f, server })}
        options={["HiTech", "HiTech-Mobile"]}
      />
      <Select
        label="Должность"
        value={f.role}
        onChange={(role) => setF({ ...f, role })}
        options={roleOptions}
      />
      {tab === "roster" ? (
        <>
          <label className="st-field">
            <span>Состав</span>
            <select
              value={f.active}
              onChange={(e) => setF({ ...f, active: e.target.value })}
            >
              <option value="active">Активные</option>
              <option value="">Все</option>
              <option value="inactive">Архив</option>
            </select>
          </label>
          <label className="st-field">
            <span>Сортировка</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="role">Должность</option>
              <option value="nick">Ник</option>
              <option value="warnings">Выговоры</option>
              <option value="balance">Баланс</option>
            </select>
          </label>
        </>
      ) : (
        <>
          <label className="st-field">
            <span>Сотрудник</span>
            <select
              value={f.employee}
              onChange={(e) => setF({ ...f, employee: e.target.value })}
            >
              <option value="">Все</option>
              {data?.root && (
                <option value="__unlinked">
                  Не сопоставлены с текущим составом
                </option>
              )}
              {[...new Set((data?.events || []).map((e) => e.nick))]
                .sort()
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
          <Select
            label="Действие"
            value={f.type}
            onChange={(type) => setF({ ...f, type })}
            options={[
              ...new Set((data?.events || []).map((e) => e.kind)),
            ].sort()}
          />
          <label className="st-field">
            <span>Источник</span>
            <select
              value={f.source}
              onChange={(e) => setF({ ...f, source: e.target.value })}
            >
              <option value="">Все</option>
              <option value="sheet">Таблица</option>
              <option value="site">Сайт</option>
              <option value="sync">Сверка</option>
            </select>
          </label>
          <label className="st-field">
            <span>Автор</span>
            <input
              value={f.author}
              placeholder="Кто выдал"
              onChange={(e) => setF({ ...f, author: e.target.value })}
            />
          </label>
          <Dates f={f} set={setF} />
        </>
      )}
      </div>
    </div>
  );
}
