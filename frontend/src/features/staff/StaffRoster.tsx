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
const limit = 30;
export function StaffRoster({
  data,
  people,
  filters,
  page,
  setPage,
  setSelected,
  setDF,
}: {
  data: Data;
  people: Member[];
  filters: ReactNode;
  page: number;
  setPage: (v: number) => void;
  setSelected: (v: string) => void;
  setDF: (v: Filters) => void;
}) {
  return (
    <>
      <div className="st-kpis">
        <Kpi
          label="В составе"
          value={data.members.filter((p) => p.active).length}
        />
        <Kpi
          label="HiTech"
          value={
            data.members.filter((p) => p.active && p.server === "HiTech").length
          }
        />
        <Kpi
          label="Mobile"
          value={
            data.members.filter((p) => p.active && p.server === "HiTech-Mobile")
              .length
          }
        />
        <Kpi
          label="Требуют внимания"
          value={
            data.members.filter((p) => p.active && p.review_removal).length
          }
        />
      </div>
      {filters}
      <div className="st-section-head">
        <h2>Сотрудники</h2>
        <small>{people.length} найдено</small>
      </div>
      <div className="st-roster">
        {people.slice(0, page * limit).map((p) => (
          <button
            className="st-person"
            key={p.id}
            onClick={() => {
              setSelected(p.id);
              setDF({ ...initialFilters, active: "" });
            }}
          >
            <Avatar p={p} />
            <div className="st-person-name">
              <strong>{p.nick}</strong>
              <small>
                {p.role} · {p.server}
              </small>
            </div>
            <div className="st-person-meta">
              <span className={p.warnings ? "st-warn" : ""}>
                {p.warnings} выгов.
              </span>
              <small>
                {p.oral} устн. · {p.balance} DC
              </small>
            </div>
            <span className="st-chevron">›</span>
          </button>
        ))}
      </div>
      {!people.length && (
        <div className="st-empty">
          {data.root && !data.sync
            ? "Состав ещё не загружен. Актуализируйте данные."
            : "Нет сотрудников по фильтрам"}
        </div>
      )}
      {people.length > page * limit && (
        <button onClick={() => setPage(page + 1)}>Ещё</button>
      )}
    </>
  );
}
