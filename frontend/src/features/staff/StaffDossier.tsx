import type { ReactNode } from "react";
import * as api from "./api";
import type { Data, Member, Event, Settings, Preview } from "./api";
import {
  actionLabels,
  clean,
  fieldLabels,
  hours,
  initialFilters,
  reqLabels,
  roleOptions,
  statusLabels,
} from "./model";
import type { Filters } from "./model";
import { Select, Dates, Avatar, Kpi, Timeline } from "./StaffControls";
import type { Modal } from "./StaffDialog";
export function StaffDossier({
  data,
  member,
  related,
  manager,
  setSelected,
  setModal,
  modify,
  df,
  setDF,
  online,
  onlineLoaded,
  busy,
  loadOnline,
  history,
  editEvent,
}: {
  data: Data;
  member: Member;
  related?: Member[];
  manager: boolean;
  setSelected: (v: string) => void;
  setModal: (v: Modal | null) => void;
  modify: (kind: string, p: Member) => void;
  df: Filters;
  setDF: (v: Filters) => void;
  online: api.Online[] | null;
  onlineLoaded: string;
  busy: boolean;
  loadOnline: () => Promise<void>;
  history: Event[];
  editEvent: (e: Event) => void;
}) {
  return (
    <>
      <button className="st-back" onClick={() => setSelected("")}>
        ‹ К составу
      </button>
      {related && related.length > 1 && <nav className="st-person-server-switch" aria-label="Досье по серверам">
        {[...related].sort((a,b) => a.server.localeCompare(b.server)).map(p => (
          <button type="button" key={p.id} className={p.id === member.id ? "active" : ""} aria-current={p.id === member.id ? "page" : undefined} aria-label={`Досье · ${p.server}`} onClick={() => {
            if (p.id !== member.id) {
              setDF({ ...initialFilters, active: "" });
              setSelected(p.id);
            }
          }}>
            <strong>{p.server}</strong><small>{p.role}{!p.active && " · Архив"}</small>
          </button>
        ))}
      </nav>}
      <div className="st-hero">
        <Avatar p={member} />
        <div>
          <div className="st-eyebrow">ЛИЧНОЕ ДЕЛО / {member.server}</div>
          <h2>{member.nick}</h2>
          <p>
            {member.role} · {member.active ? "В составе" : "Архив"}
          </p>
          {manager && (
            <small>{member.email || "Google-почта не связана"}{data.root && member.binding_source === "shared" ? " · общая привязка" : ""}</small>
          )}
        </div>
        {data.root && (
          <button
            onClick={() =>
              setModal({
                type: "bind",
                title: "Связать Google-аккаунт",
                value: {
                  member_id: member.id,
                  email: member.email || "",
                  manager: !!member.manager,
                },
              })
            }
          >
            Привязка
          </button>
        )}
      </div>
      {data.root && member.binding_conflict && <p className="st-error" role="alert">{member.binding_conflict} Откройте «Привязка» для проверки.</p>}
      <div className="st-kpis">
        <Kpi label="Выговоры" value={`${member.warnings}/3`} />
        <Kpi label="Устники" value={`${member.oral}/3`} />
        <Kpi label="Баланс" value={`${member.balance} DC`} />
        <Kpi
          label="Дни"
          value={`+${clean(member.plus)} / −${clean(member.minus)}`}
        />
        <Kpi label="На должности с" value={member.started || "—"} />
        <Kpi label="Расчётное повышение" value={member.promotion_date || "—"} />
      </div>
      {member.review_removal && (
        <div className="st-error">
          Достигнут порог трёх выговоров. Требуется решение руководителя;
          автоматического снятия нет.
        </div>
      )}
      {manager &&
        member.active &&
        (data.root ||
          (!data.own.includes(member.id) &&
            !roleOptions.slice(5).includes(member.source_role))) && (
          <div className="st-block">
            <div className="st-section-head">
              <h2>Быстрые действия</h2>
              <span className="st-pill">Только сайт</span>
            </div>
            <div className="st-chips">
              {Object.entries(actionLabels).filter(([k])=>api.allows(data,api.actionPermission(k),member.server)).map(([k, v]) => (
                <button
                  key={k}
                  className={k === "warn" || k === "dismiss" ? "st-danger" : ""}
                  onClick={() => modify(k, member)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        )}
      <div className="st-block">
        <div className="st-section-head">
          <h2>Активность и история</h2>
          {api.allows(data,"staff:request",member.server)&&<button
            onClick={() =>
              setModal({
                type: "request",
                title: "Новая заявка",
                value: {
                  member_id: member.id,
                  kind: "weekly",
                  description: "",
                },
              })
            }
          >
            + Заявка
          </button>}
        </div>
        <Dates f={df} set={setDF} />
        <div className="st-filters">
          <label className="st-field st-search">
            <span>Поиск по истории</span>
            <input
              value={df.q}
              onChange={(e) => setDF({ ...df, q: e.target.value })}
            />
          </label>
          <Select
            label="Событие"
            value={df.type}
            onChange={(type) => setDF({ ...df, type })}
            options={[
              ...new Set(
                data.events
                  .filter((e) => e.member_id === member.id)
                  .map((e) => e.kind),
              ),
            ]}
          />
          <label className="st-field">
            <span>Источник</span>
            <select
              value={df.source}
              onChange={(e) => setDF({ ...df, source: e.target.value })}
            >
              <option value="">Все</option>
              <option value="site">Сайт</option>
              <option value="sheet">Таблица</option>
              <option value="sync">Сверка</option>
            </select>
          </label>
        </div>
        <div className="st-section-head">
          <h3>Онлайн</h3>
          <button onClick={loadOnline} disabled={busy}>
            Загрузить за период
          </button>
        </div>
        {online ? (
          <>
            <p className="st-muted">
              {onlineLoaded} · всего{" "}
              {hours(online.reduce((a, b) => a + b.ms, 0))}
            </p>
            <div className="st-chart">
              {online.map((d) => (
                <div key={d.day} title={`${d.day}: ${hours(d.ms)}`}>
                  <i
                    style={{
                      height: `${Math.max(3, (d.ms / Math.max(1, ...online.map((x) => x.ms))) * 100)}%`,
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="st-muted">
              Расчёт по старому тарифу бота:{" "}
              {Math.floor(online.reduce((a, b) => a + b.ms, 0) / 3600000) * 10}{" "}
              DC за выбранный период (справочно; не начисляется автоматически).
            </p>
            <details>
              <summary>По дням</summary>
              {online.map((d) => (
                <div className="st-detail-row" key={d.day}>
                  <span>{d.day}</span>
                  <strong>{hours(d.ms)}</strong>
                </div>
              ))}
            </details>
          </>
        ) : (
          <p className="st-muted">
            Подтверждённая статистика из API онлайна, не оценки.
          </p>
        )}
        <h3>Хронология · {history.length}</h3>
        <Timeline events={history} editable={manager&&api.allows(data,"staff:logs",member.server)} onEdit={editEvent} />
      </div>
    </>
  );
}
