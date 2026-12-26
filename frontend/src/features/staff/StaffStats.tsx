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
export function StaffStats({
  events,
  filters,
}: {
  events: Event[];
  filters: ReactNode;
}) {
  return (
    <>
      {filters}
      <div className="st-kpis">
        <Kpi label="Событий" value={events.length} />
        <Kpi
          label="Уникальных сотрудников"
          value={new Set(events.map((e) => e.member_id).filter(Boolean)).size}
        />
        <Kpi
          label="Из таблицы"
          value={events.filter((e) => e.source === "sheet").length}
        />
        <Kpi
          label="На сайте"
          value={events.filter((e) => e.source === "site").length}
        />
      </div>
      <div className="st-block">
        <h2>По типам событий</h2>
        {[...new Set(events.map((e) => e.kind))]
          .map((k) => ({
            k,
            n: events.filter((e) => e.kind === k).length,
          }))
          .sort((a, b) => b.n - a.n)
          .map((v) => (
            <div className="st-stat" key={v.k}>
              <span>{v.k}</span>
              <i
                style={{
                  width: `${(v.n / Math.max(1, events.length)) * 100}%`,
                }}
              />
              <strong>{v.n}</strong>
            </div>
          ))}
      </div>
      <div className="st-block">
        <h2>По сотрудникам</h2>
        {[...new Set(events.map((e) => e.nick))]
          .map((k) => ({
            k,
            n: events.filter((e) => e.nick === k).length,
          }))
          .sort((a, b) => b.n - a.n)
          .slice(0, 100)
          .map((v) => (
            <div className="st-detail-row" key={v.k}>
              <span>{v.k}</span>
              <strong>{v.n}</strong>
            </div>
          ))}
      </div>
    </>
  );
}
