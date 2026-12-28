import { useState } from "react";
import * as api from "./api";
import type { Data, StaffRequest } from "./api";
import { reqLabels, statusLabels } from "./model";
import type { Filters } from "./model";
import type { Modal } from "./StaffDialog";
import { activeOwn, canReview, cannotApprove, requestDetailEntries } from "./staffRequestsModel";
import "./staff-requests.css";

export function RequestSummary({ request, data, compact = false }: {request: StaffRequest; data: Data; compact?: boolean}) {
  const member = data.members.find((p) => p.id === request.member_id);
  const fields = requestDetailEntries(request);
  return (
    <div className="st-req-summary">
      <div className="st-req-card-head">
        <div>
          <strong>{reqLabels[request.kind] || request.kind}</strong>
          <small>{member?.nick || "Сотрудник"}{member?.server ? " · " + member.server : ""}</small>
        </div>
        <span className={"st-req-status st-req-status-" + request.status}>{statusLabels[request.status] || request.status}</span>
      </div>
      <p className="st-req-description">{request.description}</p>
      {!!fields.length && (
        <dl className="st-req-details">
          {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
      {!compact && (
        <small className="st-req-created">Создано: {request.created.slice(0, 10)}</small>
      )}
      {!!request.decision && (
        <div className="st-req-decision">
          <small>Решение руководителя</small>
          <p>{request.decision}</p>
        </div>
      )}
    </div>
  );
}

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
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const members = activeOwn(data);
  const canCreate = members.length > 0 && api.allows(data, "staff:request");
  const pending = data.requests.filter(r => r.status === "pending").length;
  const query = f.q.toLowerCase().trim();
  const shown = data.requests
    .filter(r => {
      const member = data.members.find(p => p.id === r.member_id);
      const fields = requestDetailEntries(r).flat().join(" ");
      return (!kind || r.kind === kind) && (!status || r.status === status) &&
        (!query || [r.description, reqLabels[r.kind] || r.kind, statusLabels[r.status] || r.status,
          member?.nick || "", member?.server || "", r.decision, fields].join(" ").toLowerCase().includes(query));
    })
    .slice()
    .sort((a,b) => b.created.localeCompare(a.created) || a.id.localeCompare(b.id));
  const openNew = () => {
    if (!canCreate) return;
    setModal({
      type:"request",
      title:"Новая заявка",
      value:{member_id:members[0].id,kind:"",description:"",details:{}},
    });
  };
  return (
    <div className="st-req-page">
      <div className="st-req-toolbar">
        <div>
          <h2>Заявки</h2>
          <small>{pending} на рассмотрении · {data.requests.length} всего</small>
        </div>
        {canCreate && <button className="st-primary" onClick={openNew}>+ Новая заявка</button>}
      </div>
      {!canCreate && (
        <div className="st-req-info">
          {members.length ? "У вас нет права создавать заявки." : "Для создания заявки нужен активный привязанный профиль сотрудника."}
        </div>
      )}
      <div className="st-req-filters">
        <label className="st-field st-req-search">
          <span>Поиск</span>
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Ник, описание или тип" />
        </label>
        <label className="st-field">
          <span>Тип</span>
          <select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="">Все типы</option>
            {Object.entries(reqLabels).map(([k,label]) => <option value={k} key={k}>{label}</option>)}
          </select>
        </label>
        <label className="st-field">
          <span>Статус</span>
          <select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Все статусы</option>
            {Object.entries(statusLabels).map(([k,label]) => <option value={k} key={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="st-req-list">
        {shown.map(r => {
          const canDecide = canReview(data,r);
          const approvalReason = canDecide ? cannotApprove(data,r) : "";
          return (
            <article className="st-block st-req-card" key={r.id}>
              <RequestSummary request={r} data={data} />
              {canDecide && (
                <div className="st-req-review">
                  <div className="st-req-review-actions">
                    {!approvalReason && (
                      <button
                        type="button"
                        className="st-req-approve"
                        onClick={() => setModal({type:"review",title:"Одобрить заявку",value:{id:r.id,status:"approved",reason:""}})}
                      >Одобрить</button>
                    )}
                    <button
                      type="button"
                      className="st-req-reject"
                      onClick={() => setModal({type:"review",title:"Отклонить заявку",value:{id:r.id,status:"rejected",reason:""}})}
                    >Отклонить</button>
                  </div>
                  {approvalReason && <small>{approvalReason}</small>}
                </div>
              )}
            </article>
          );
        })}
        {!shown.length && (
          <div className="st-empty st-req-empty">
            <strong>{data.requests.length ? "Нет заявок по выбранным фильтрам" : "Пока нет заявок"}</strong>
            <p>{data.requests.length ? "Попробуйте изменить поиск, тип или статус." : canCreate ? "Нажмите «Новая заявка», чтобы выбрать тип и увидеть условия." : "Доступные заявки появятся здесь."}</p>
            {!!data.requests.length && (query || kind || status) && <button onClick={() => {setF({...f,q:""});setKind("");setStatus("");}}>Сбросить фильтры</button>}
          </div>
        )}
      </div>
    </div>
  );
}
