import type { ReactNode } from "react";
import type { Data } from "./api";
import type { MachineCatalogItem } from "../machines/model";
import { StaffRequestForm } from "./StaffRequestForm";
import { RequestSummary } from "./StaffRequests";
import { canReview, cannotApprove, requestError, requestPayload } from "./staffRequestsModel";
import { StaffItemEditor, canSaveStaffItem } from "./StaffItemEditor";
export type Modal = {
  type: "action" | "bind" | "log" | "request" | "review" | "item";
  value: Record<string, unknown>;
  title: string;
};
export function StaffDialog({
  modal,
  data,
  busy,
  error,
  setModal,
  setValue,
  change,
  catalog = [],
  renderIcon = () => null,
  serverId,
}: {
  modal: Modal | null;
  data: Data | null;
  busy: boolean;
  error: string;
  setModal: (v: Modal | null) => void;
  setValue: (k: string, v: unknown) => void;
  change: (op: string, v: unknown) => Promise<void>;
  catalog?: readonly MachineCatalogItem[];
  renderIcon?: (raw: string) => ReactNode;
  serverId?: string;
}) {
  const request = modal?.type === "review" && data
    ? data.requests.find(r => r.id === modal.value.id)
    : undefined;
  const creationError = modal?.type === "request" ? requestError(data,modal.value) : "";
  const reviewingAllowed = !!(request && data && canReview(data,request) &&
    ["approved","rejected"].includes(String(modal?.value.status)) &&
    (modal?.value.status !== "approved" || !cannotApprove(data,request)));
  const reviewReason = String(modal?.value.reason || "").trim();
  const reviewError = modal?.type === "review" && (!reviewingAllowed || !reviewReason || reviewReason.length > 2000);
  const itemError = modal?.type === "item" && !canSaveStaffItem(modal.value,serverId);
  const disabled = busy || !!creationError || !!reviewError || !!itemError;
  return (
    modal && (
      <div className="st-overlay" onClick={() => !busy && setModal(null)}>
        <form
          className={"st-dialog"+(["request","review"].includes(modal.type)?" st-req-dialog":"")}
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-dialog-title"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            if (disabled) return;
            if (modal.type === "request") {
              void change("request",requestPayload(modal.value));
            } else if (modal.type === "review") {
              void change("review",{id:modal.value.id,status:modal.value.status,reason:reviewReason});
            } else if (modal.type === "item") {
              const {quote_pending,quote_error,quote_reason,quote_restricted,...payload}=modal.value;
              void change("item",payload);
            } else void change(modal.type, modal.value);
          }}
        >
          <div className="st-section-head">
            <h2 id="staff-dialog-title">{modal.title}</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => setModal(null)}
              aria-label="Закрыть"
            >
              ✕
            </button>
          </div>
          {modal.type === "bind" ? (
            <>
              <label className="st-field">
                <span>Google-почта сотрудника</span>
                <input
                  type="email"
                  value={String(modal.value.email || "")}
                  onChange={(e) => setValue("email", e.target.value)}
                  placeholder="name@example.com"
                />
              </label>
              <label className="st-check">
                <input
                  type="checkbox"
                  checked={!!modal.value.manager}
                  onChange={(e) => setValue("manager", e.target.checked)}
                />{" "}
                Управление своим сервером (только руководитель по составу)
              </label>
              <p className="st-muted">
                Проверьте адрес у владельца аккаунта. Пустое поле отвязывает
                почту.
              </p>
            </>
          ) : modal.type === "item" ? (
            <StaffItemEditor
              value={modal.value}
              setValue={setValue}
              catalog={catalog}
              renderIcon={renderIcon}
              serverId={serverId}
            />
          ) : modal.type === "request" ? (
            <StaffRequestForm data={data} modal={modal} setValue={setValue} setModal={setModal} />
          ) : modal.type === "review" ? (
            <div className="st-req-form">
              {request && data && <RequestSummary request={request} data={data} compact />}
              <div className="st-req-info">
                <strong>{modal.value.status === "approved" ? "Подтвердите одобрение" : "Подтвердите отказ"}</strong>
                {modal.value.status === "approved" && request?.kind === "purchase"
                  ? "Одобрение спишет стоимость заявки с локального баланса сотрудника. Предмет или услуга не выдаётся в игре автоматически."
                  : modal.value.status === "approved" && ["shop","extra"].includes(request?.kind || "")
                    ? "Одобрение может начислить DC на локальный баланс по действующим правилам."
                    : modal.value.status === "approved"
                      ? "Одобрение сохранит решение в журнале сайта. Другие действия остаются ручными."
                      : "Отказ сохранит решение и причину. Оплата или выдача предметов не производится."}
              </div>
              {!reviewingAllowed && <p role="alert" className="st-req-invalid">{request && data && modal.value.status==="approved" ? cannotApprove(data,request) || "Заявка больше недоступна для одобрения." : "Заявка больше недоступна для рассмотрения."}</p>}
              <label className="st-field">
                <span>Причина решения (обязательно)</span>
                <textarea rows={3} maxLength={2000} required value={String(modal.value.reason || "")} onChange={(e)=>setValue("reason",e.target.value)} />
              </label>
            </div>
          ) : (
            <>
              {modal.type === "action" &&
                ["plus", "minus", "credit", "debit"].includes(
                  String(modal.value.kind),
                ) && (
                  <label className="st-field">
                    <span>Количество</span>
                    <input
                      type="number"
                      min="1"
                      max="1000000"
                      value={Number(modal.value.amount)}
                      onChange={(e) =>
                        setValue("amount", Number(e.target.value))
                      }
                      required
                    />
                  </label>
                )}
              {modal.type === "log" && (
                <label className="st-field">
                  <span>Описание</span>
                  <textarea
                    rows={4}
                    required
                    value={String(modal.value.description || "")}
                    onChange={(e) => setValue("description", e.target.value)}
                  />
                </label>
              )}
              <label className="st-field">
                  <span>Причина / комментарий</span>
                  <textarea
                    rows={3}
                    required
                    value={String(modal.value.reason || "")}
                    onChange={(e) => setValue("reason", e.target.value)}
                  />
              </label>
            </>
          )}
          <div className="st-notice">
            {modal.type==="request" || modal.type==="review"
              ? "Только сайт: Google-таблица и игра не изменяются."
              : "Изменение применяется только в базе сайта. Google-таблица не затрагивается."}
          </div>
          {error && (
            <p role="alert" className="st-error">
              {error}
            </p>
          )}
          <button type="submit" className="st-primary" disabled={disabled}>
            {modal.type === "request" ? "Отправить заявку" : modal.type === "review" ? (modal.value.status==="approved" ? "Подтвердить одобрение" : "Подтвердить отказ") : "Сохранить"}
          </button>
        </form>
      </div>
    )
  );
}
