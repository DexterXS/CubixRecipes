import type { ReactNode } from "react";
import type { Event } from "./api";
import { Kpi } from "./StaffControls";

function countBy(events: Event[], property: "kind" | "nick") {
  const counts = new Map<string, number>();
  for (const event of events) {
    const key = event[property];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}

export function StaffStats({ events, filters }: { events: Event[]; filters: ReactNode }) {
  const types = countBy(events, "kind");
  const people = countBy(events, "nick").slice(0, 100);
  return (
    <>
      {filters}
      <div className="st-kpis st-stats-kpis">
        <Kpi label="Событий" value={events.length} />
        <Kpi label="Уникальных сотрудников" value={new Set(events.map((e) => e.member_id).filter(Boolean)).size} />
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
          {people.map(({ key, count }) => (
            <div className="st-detail-row st-stats-person-row" key={key}>
              <span>{key}</span>
              <strong className="st-stat-number">{count}</strong>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
