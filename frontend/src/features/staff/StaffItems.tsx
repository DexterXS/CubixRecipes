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
export function StaffItems({
  data,
  setModal,
}: {
  data: Data;
  setModal: (v: Modal | null) => void;
}) {
  return (
    <>
      <div className="st-section-head">
        <h2>Каталог предметов за DC</h2>
        {data.root && (
          <button
            className="st-primary"
            onClick={() =>
              setModal({
                type: "item",
                title: "Добавить предмет",
                value: {
                  name: "",
                  reference: "",
                  price: 1,
                  active: true,
                },
              })
            }
          >
            + Предмет
          </button>
        )}
      </div>
      <p className="st-muted">
        Отдельный локальный каталог цен, без изменений игрового магазина и
        Google-таблицы.
      </p>
      {data.items
        .filter((i) => data.root || i.active)
        .map((i) => (
          <article key={i.id} className="st-person">
            <div className="st-person-name">
              <strong>{i.name}</strong>
              <small>
                {i.reference} · {i.active ? "Доступен" : "Архив"}
              </small>
            </div>
            <strong>{i.price} DC</strong>
            {data.root && (
              <button
                onClick={() =>
                  setModal({
                    type: "item",
                    title: "Редактировать предмет",
                    value: { ...i },
                  })
                }
              >
                Правка
              </button>
            )}
            {i.active && data.own.length > 0 && api.allows(data,"staff:request") && (
              <button
                onClick={() =>
                  setModal({
                    type: "request",
                    title: "Покупка",
                    value: {
                      member_id: data.own[0],
                      kind: "purchase",
                      item_id: i.id,
                      quantity: 1,
                      description: "Покупка предмета",
                    },
                  })
                }
              >
                Заявка
              </button>
            )}
          </article>
        ))}
      {!data.items.length && <div className="st-empty">Каталог ещё пуст</div>}
    </>
  );
}
