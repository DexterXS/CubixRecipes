import type { ReactNode } from "react";
import type { Event, Member } from "./api";
import { groupRosterMembers } from "./model";
import { Kpi } from "./StaffControls";

function countBy(events: Event[], property: "kind" | "nick") {
  const counts = new Map<string, number>();
  for (const event of events) {
    const key = event[property];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}

export function StaffStats({ events, filters, members = [] }: { events: Event[]; filters: ReactNode; members?: Member[] }) {
  const types = countBy(events, "kind");
  const groups = groupRosterMembers(members);
  const known = new Map(groups.flatMap(g => {
    const label = [...g.members].sort((a,b) => a.server.localeCompare(b.server))[0].nick;
    return g.members.map(p => [p.id, {key:g.key,label,server:p.server}] as const);
  }));
  const positions = new Set<string>();
  const knownPeople = new Set<string>();
  const counts = new Map<string, { key: string; label: string; detail?: string; servers: Set<string>; count: number }>();
  for (const event of events) {
    const group = event.member_id ? known.get(event.member_id) : undefined;
    if (group && event.member_id) {
      positions.add(event.member_id);
      knownPeople.add(group.key);
    }
    const key = group?.key ?? (event.member_id ? `historical:${event.member_id}` : `unlinked:${event.nick}`);
    const label = group?.label ?? event.nick;
    const detail = group ? undefined : event.member_id ? "Досье не в составе" : "Ник без досье";
    const row = counts.get(key) || {key,label,detail,servers:new Set<string>(),count:0};
    if (group) row.servers.add(group.server);
    row.count++;
    counts.set(key,row);
  }
  const people = [...counts.values()].sort((a,b)=>b.count-a.count).slice(0,100);
  return (
    <>
      {filters}
      <div className="st-kpis st-stats-kpis">
        <Kpi label="Событий" value={events.length} />
        <Kpi label="Людей с событиями" value={knownPeople.size} extra={`Позиций: ${positions.size} · сопоставленные`} />
        <Kpi label="Из таблицы" value={events.filter((e) => e.source === "sheet").length} />
        <Kpi label="На сайте" value={events.filter((e) => e.source === "site").length} />
      </div>
      <div className="st-stats-grid">
        <section className="st-block st-stats-panel" aria-label="По типам событий">
          <h2>По типам событий</h2>
          {types.length === 0 && <p className="st-stats-empty">Нет событий за выбранный период</p>}
          <div className="st-stat-list">
            {types.map(({ key, count }) => {
              const share = (count / Math.max(1, events.length)) * 100;
              return (
                <div className="st-stat st-stat-measure" key={key}>
                  <span className="st-stat-label">{key}</span>
                  <strong className="st-stat-number">{count}</strong>
                  <span className="st-stat-track" aria-hidden="true">
                    <i style={{ width: `${share}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="st-block st-stats-panel" aria-label="По сотрудникам">
          <h2>По сотрудникам</h2>
          {people.length === 0 && <p className="st-stats-empty">Нет сотрудников за выбранный период</p>}
          {people.map(({ key, label, detail, servers, count }) => (
            <div className="st-detail-row st-stats-person-row" key={key}>
              <span>{label}{(detail || servers.size > 0) && <small className="st-stats-person-detail">{detail || [...servers].sort().join(" · ")}</small>}</span>
              <strong className="st-stat-number">{count}</strong>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
