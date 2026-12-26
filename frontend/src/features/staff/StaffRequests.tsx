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
export function StaffRequests({
  data,
  f,
  setF,
  setModal,
}: {
  data: Data;
  f: Filters;
  setF: (v: Filters) => void;
  setModal: (v: Modal | null) => void;
}) {
  return (
    <>
      <div className="st-section-head">
        <h2>Заявки</h2>
        {data.own.length > 0 && api.allows(data,"staff:request") && (
          <button
            className="st-primary"
            onClick={() =>
              setModal({
                type: "request",
                title: "Новая заявка",
                value: {
                  member_id: data.own[0],
                  kind: "weekly",
                  description: "",
                },
              })
            }
          >
            + Заявка
          </button>
        )}
      </div>
      <div className="st-filters">
        <label className="st-field st-search">
          <span>Поиск / тип / статус</span>
          <input
            value={f.q}
            onChange={(e) => setF({ ...f, q: e.target.value })}
          />
        </label>
      </div>
      {data.requests
        .filter((r) =>
          `${r.description} ${reqLabels[r.kind]} ${statusLabels[r.status]} ${data.members.find((p) => p.id === r.member_id)?.nick}`
            .toLowerCase()
            .includes(f.q.toLowerCase()),
        )
        .map((r) => {
          const p = data.members.find((p) => p.id === r.member_id);
          return (
            <article className="st-block" key={r.id}>
              <div className="st-section-head">
                <strong>
                  {reqLabels[r.kind] || r.kind} · {p?.nick}
                </strong>
                <span className="st-pill">{statusLabels[r.status]}</span>
              </div>
              <p>{r.description}</p>
              <small>
                {r.created.slice(0, 10)} {r.decision}
              </small>
              {r.status === "pending" && api.allows(data,"staff:review") &&
                (data.root ||
                  (p && !data.own.includes(p.id) && data.managed_servers.includes(p.server))) && (
                  <div className="st-chips">
                    {["approved", "rejected"].map((status) => (
                      <button
                        key={status}
                        onClick={() =>
                          setModal({
                            type: "review",
                            title: statusLabels[status],
                            value: { id: r.id, status, reason: "" },
                          })
                        }
                      >
                        {statusLabels[status]}
                      </button>
                    ))}
                  </div>
                )}
            </article>
          );
        })}
      {!data.requests.length && <div className="st-empty">Нет заявок</div>}
    </>
  );
}
