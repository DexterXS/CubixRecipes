import type { Data } from "./api";
import { reqLabels } from "./model";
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
}: {
  modal: Modal | null;
  data: Data | null;
  busy: boolean;
  error: string;
  setModal: (v: Modal | null) => void;
  setValue: (k: string, v: unknown) => void;
  change: (op: string, v: unknown) => Promise<void>;
}) {
  return (
    modal && (
      <div className="st-overlay" onClick={() => !busy && setModal(null)}>
        <form
          className="st-dialog"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            void change(modal.type, modal.value);
          }}
        >
          <div className="st-section-head">
            <h2>{modal.title}</h2>
            <button
              type="button"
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
            <>
              <label className="st-field">
                <span>Название</span>
                <input
                  required
                  value={String(modal.value.name || "")}
                  onChange={(e) => setValue("name", e.target.value)}
                />
              </label>
              <label className="st-field">
                <span>ID / код предмета или кита</span>
                <input
                  required
                  value={String(modal.value.reference || "")}
                  onChange={(e) => setValue("reference", e.target.value)}
                />
              </label>
              <label className="st-field">
                <span>Цена DC</span>
                <input
                  type="number"
                  min="1"
                  required
                  value={Number(modal.value.price)}
                  onChange={(e) => setValue("price", Number(e.target.value))}
                />
              </label>
              <label className="st-check">
                <input
                  type="checkbox"
                  checked={!!modal.value.active}
                  onChange={(e) => setValue("active", e.target.checked)}
                />{" "}
                Доступен для заявок
              </label>
            </>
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
              {modal.type === "request" && (
                <label className="st-field">
                  <span>Тип заявки</span>
                  <select
                    value={String(modal.value.kind)}
                    onChange={(e) => setValue("kind", e.target.value)}
                  >
                    {Object.entries(reqLabels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {modal.type === "request" && modal.value.kind === "purchase" && (
                <>
                  <label className="st-field">
                    <span>Предмет</span>
                    <select
                      required
                      value={String(modal.value.item_id || "")}
                      onChange={(e) => setValue("item_id", e.target.value)}
                    >
                      <option value="">Выберите</option>
                      {data?.items
                        .filter((i) => i.active)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} · {i.price} DC
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="st-field">
                    <span>Количество</span>
                    <input
                      type="number"
                      min="1"
                      max="64"
                      required
                      value={Number(modal.value.quantity || 1)}
                      onChange={(e) =>
                        setValue("quantity", Number(e.target.value))
                      }
                    />
                  </label>
                </>
              )}
              {(modal.type === "log" || modal.type === "request") && (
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
              {modal.type !== "request" && (
                <label className="st-field">
                  <span>Причина / комментарий</span>
                  <textarea
                    rows={3}
                    required
                    value={String(modal.value.reason || "")}
                    onChange={(e) => setValue("reason", e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          <div className="st-notice">
            Изменение применяется только в базе сайта. Google-таблица не
            затрагивается.
          </div>
          {error && (
            <p role="alert" className="st-error">
              {error}
            </p>
          )}
          <button type="submit" className="st-primary" disabled={busy}>
            Сохранить
          </button>
        </form>
      </div>
    )
  );
}
