import { useMemo, type ReactNode } from "react";
import type { Data, Member } from "./api";
import { initialFilters, groupRosterMembers } from "./model";
import type { Filters } from "./model";
import { Avatar, Kpi } from "./StaffControls";
import "./staff-roster-people.css";

const limit = 30;

function ServerDetails({member: p, showArrow = true}: {member: Member; showArrow?: boolean}) {
  return (
    <>
      <div className="st-person-name">
        <span className={`st-server-badge ${p.server === "HiTech-Mobile" ? "mobile" : ""}`}>{p.server}</span>
        <small>{p.role}{!p.active && " · Архив"}</small>
      </div>
      <div className="st-person-meta">
        <span className={p.warnings ? "st-warn" : ""}>{p.warnings} выгов.</span>
        <small>{p.oral} устн. · {p.balance} DC</small>
      </div>
      {showArrow && <span className="st-chevron" aria-hidden="true">›</span>}
    </>
  );
}

export function StaffRoster({
  data, people, filters, page, setPage, setSelected, setDF,
}: {
  data: Data;
  people: Member[];
  filters: ReactNode;
  page: number;
  setPage: (v: number) => void;
  setSelected: (v: string) => void;
  setDF: (v: Filters) => void;
}) {
  const groups = useMemo(() => groupRosterMembers(data.members, people), [data.members, people]);
  const active = useMemo(() => data.members.filter(p => p.active), [data.members]);
  const activeGroups = useMemo(() => groupRosterMembers(data.members, active), [data.members, active]);
  const review = active.filter(p => p.review_removal);
  function open(p: Member) {
    setSelected(p.id);
    setDF({ ...initialFilters, active: "" });
  }
  return (
    <>
      <div className="st-kpis">
        <Kpi label="Людей в составе" value={activeGroups.length} extra={`Позиций: ${active.length}`} />
        <Kpi label="HiTech · позиции" value={active.filter(p => p.server === "HiTech").length} />
        <Kpi label="Mobile · позиции" value={active.filter(p => p.server === "HiTech-Mobile").length} />
        <Kpi label="Требуют внимания" value={activeGroups.filter(g => g.members.some(p => p.review_removal)).length} extra={review.length ? `Позиций: ${review.length}` : undefined} />
      </div>
      {filters}
      <div className="st-section-head st-roster-heading">
        <h2>Сотрудники</h2>
        <small>Людей: {groups.length} · позиций: {people.length}</small>
      </div>
      <div className="st-roster">
        {groups.slice(0, page * limit).map(({key, members, conflict}) => {
          const ordered = [...members].sort((a,b) => a.server.localeCompare(b.server));
          // Stable visible spelling regardless of sorting by role, warnings or wallet.
          const p = ordered[0];
          const sameSummary = members.length > 1 && members.every(m =>
            m.role === p.role && m.active === p.active && m.warnings === p.warnings &&
            m.oral === p.oral && m.balance === p.balance
          );
          return (
            <article key={key} className="st-person-card" aria-label={`Сотрудник ${p.nick}`}>
              {members.length === 1 ? (
                <button className="st-person-single" type="button" onClick={() => open(p)} aria-label={`Открыть досье ${p.nick} · ${p.server}`}>
                  <Avatar p={p}/>
                  <div className="st-person-content">
                    <strong className="st-person-title">{p.nick}</strong>
                    <div className="st-person-server-line"><ServerDetails member={p}/></div>
                  </div>
                </button>
              ) : (
                <>
                  <button className="st-person-group-head" type="button" aria-label={`Открыть досье ${p.nick} · ${ordered[0].server}`} onClick={() => open(ordered[0])}>
                    <Avatar p={p}/>
                    <strong className="st-person-title">{p.nick}</strong>
                    <span className="st-server-count">{members.length} сервера</span>
                    <span className="st-chevron" aria-hidden="true">›</span>
                  </button>
                  {sameSummary ? (
                    <div className="st-person-shared">
                      <div className="st-person-shared-chips">
                        {ordered.map(m => <button key={m.id} className={`st-server-badge ${m.server === "HiTech-Mobile" ? "mobile" : ""}`} type="button" aria-label={`Досье ${p.nick} · ${m.server}`} onClick={() => open(m)}>{m.server} <span aria-hidden="true">›</span></button>)}
                      </div>
                      <div className="st-person-server-line st-person-shared-summary">
                        <div className="st-person-name"><small>На каждом сервере</small><span>{p.role}{!p.active && " · Архив"}</span></div>
                        <div className="st-person-meta"><span className={p.warnings ? "st-warn" : ""}>{p.warnings} выгов.</span><small>{p.oral} устн. · {p.balance} DC</small></div>
                      </div>
                    </div>
                  ) : (
                    <div className="st-person-server-list">
                      {ordered.map(m => <button key={m.id} className="st-person-server-line" type="button" aria-label={`Досье ${p.nick} · ${m.server}`} onClick={() => open(m)}><ServerDetails member={m}/></button>)}
                    </div>
                  )}
                </>
              )}
              {conflict && <small className="st-person-conflict">⚠ Конфликт привязки · отдельное досье</small>}
            </article>
          );
        })}
      </div>
      {!groups.length && <div className="st-empty">{data.root && !data.sync ? "Состав ещё не загружен. Актуализируйте данные." : "Нет сотрудников по фильтрам"}</div>}
      {groups.length > page * limit && <button onClick={() => setPage(page + 1)}>Ещё</button>}
    </>
  );
}
