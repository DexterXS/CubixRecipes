import type { Data } from "./api";
import type { Modal } from "./StaffDialog";
import { reqLabels } from "./model";
import {
  requestProfiles, dcTotal, dcTotalIsWhole, dcTotalLabel, MAX_DC, detailValues, itemsFor, isService, purchaseUnavailable,
  requestDefinitions, requestKinds, selectOwn,
} from "./staffRequestsModel";

const dc = (value: number) => value.toLocaleString("ru-RU", {maximumFractionDigits:8});
export function StaffRequestForm({
  data,modal,setValue,setModal,
}: {
  data: Data | null;
  modal: Modal;
  setValue: (key:string,value:unknown)=>void;
  setModal: (next:Modal|null)=>void;
}) {
  if (!data) return <p className="st-req-info">Данные сотрудника пока не загружены.</p>;
  const members = requestProfiles(data);
  const member = selectOwn(data,modal.value.member_id);
  const kind = String(modal.value.kind || "");
  const definition = requestDefinitions[kind];
  const noPurchase = member ? purchaseUnavailable(data,member) : "Сначала выберите сотрудника.";
  const details = detailValues(modal.value,kind);
  const items = member ? itemsFor(data,member) : [];
  const item = items.find(x=>x.id===modal.value.item_id);
  const quantity = Number(modal.value.quantity ?? 1);
  const cost = item ? dcTotal(item.price,quantity) : 0;
  const fullCost = !!item && Number.isFinite(cost) && dcTotalIsWhole(item.price,quantity) && cost > 0;
  const datesWrong = !!details.period_start && !!details.period_end && details.period_end<details.period_start;
  const changeKind = (value:string) => setModal({...modal,value:{
    member_id:modal.value.member_id,kind:value,description:"",details:{},
    ...(value==="purchase"?{quantity:1,item_id:""}:{}),
  }});
  const changeMember = (member_id:string) => {
    const next = selectOwn(data,member_id);
    const nextKind = kind==="purchase" && (!next||purchaseUnavailable(data,next)) ? "" : kind;
    setModal({...modal,value:{member_id,kind:nextKind,description:nextKind===kind?modal.value.description:"",details:nextKind===kind?details:{},
      ...(nextKind==="purchase"?{quantity:1,item_id:""}:{})}});
  };
  return (
    <div className="st-req-form">
      {members.length>1 ? (
        <label className="st-field">
          <span>Профиль сотрудника</span>
          <select required value={String(modal.value.member_id||"")} onChange={e=>changeMember(e.target.value)}>
            <option value="">Выберите профиль</option>
            {members.map(m=><option key={m.id} value={m.id}>{m.nick} · {m.server}</option>)}
          </select>
        </label>
      ) : member ? (
        <div className="st-req-caption">От {member.nick} · {member.server} · {member.role}</div>
      ) : <p className="st-req-info">Нет активного привязанного профиля сотрудника.</p>}
      <label className="st-field">
        <span>Тип заявки</span>
        <select aria-label="Тип заявки" required value={kind} disabled={!member} onChange={(e)=>changeKind(e.target.value)}>
          <option value="">Выберите тип заявки</option>
          {requestKinds.map(k=>(
            <option key={k} value={k} disabled={k==="purchase"&&!!noPurchase}>{reqLabels[k]}{k==="purchase"&&noPurchase?" (недоступно)":""}</option>
          ))}
        </select>
      </label>
      {!definition && <p className="st-req-caption">После выбора появятся условия и поля заявки. Все заявки рассматриваются вручную.</p>}
      {member && noPurchase && !kind && <p className="st-req-caption">Покупка за DC: {noPurchase}</p>}
      {definition && (
        <>
          <div className="st-req-info">
            <strong>Что необходимо</strong>
            <p>{definition.intro}</p>
            {kind==="promotion"&&member?.promotion_date&&<small>Расчётная дата повышения: {member.promotion_date}</small>}
            <small>Описание обязательно. Остальные сведения указываются при наличии.</small>
          </div>
          {!!definition.fields?.length && (
            <>
              <div className="st-req-caption">Дополнительные сведения (необязательно)</div>
              <div className="st-req-fields">
                {definition.fields.map(field=>(
                  <label key={field.key} className={"st-field"+(field.type==="textarea"?" st-req-full":"")}>
                    <span>{field.label}</span>
                    {field.type==="textarea" ? (
                      <textarea rows={2} maxLength={1500} placeholder={field.placeholder} value={String((modal.value.details as Record<string,unknown>|undefined)?.[field.key]||"")}
                        onChange={e=>setValue("details",{...details,[field.key]:e.target.value})}/>
                    ) : (
                      <input type={field.type} maxLength={field.type==="text"?200:undefined}
                        value={String((modal.value.details as Record<string,unknown>|undefined)?.[field.key]||"")}
                        placeholder={field.placeholder}
                        min={field.key==="period_end"?details.period_start||undefined:undefined}
                        max={field.key==="period_start"?details.period_end||undefined:undefined}
                        onChange={e=>setValue("details",{...details,[field.key]:e.target.value})}/>
                    )}
                  </label>
                ))}
              </div>
              {datesWrong && <small className="st-req-invalid" role="alert">Конец периода не может быть раньше начала.</small>}
            </>
          )}
          {kind==="purchase" && (
            <>
              {!!noPurchase && <p className="st-req-info st-req-invalid" role="alert">{noPurchase}</p>}
              <label className="st-field">
                <span>Позиция каталога</span>
                <select aria-label="Позиция каталога" required disabled={!!noPurchase} value={String(modal.value.item_id || "")}
                  onChange={e=>setModal({...modal,value:{...modal.value,item_id:e.target.value,quantity:1}})}>
                  <option value="">Выберите позицию</option>
                  {items.map(i=><option key={i.id} value={i.id}>{i.name} · {dcTotalLabel(i.price,1)} DC</option>)}
                </select>
              </label>
              {item && !isService(item) && (
                <label className="st-field">
                  <span>Количество</span>
                  <input type="number" min="1" max="64" step="1" required value={String(modal.value.quantity??1)}
                    onChange={e=>setValue("quantity",e.target.value===""?"":Number(e.target.value))}/>
                </label>
              )}
              {item && isService(item) && <small>Количество: 1 (услуга)</small>}
              <div className="st-req-purchase-total">
                <div><small>Ваш баланс</small><strong>{dc(member?.balance??0)} DC</strong></div>
                <div><small>К оплате после одобрения</small><strong>{item&&Number.isFinite(cost)?dcTotalLabel(item.price,quantity)+" DC":"—"}</strong></div>
                {item && (
                  <>
                    {!Number.isInteger(quantity)||quantity<1||quantity>(isService(item)?1:64) ? (
                      <div className="st-req-info st-req-invalid">Проверьте количество.</div>
                    ) : !fullCost ? (
                      <div className="st-req-info st-req-invalid">Стоимость должна быть в целых DC. Измените количество.</div>
                    ) : cost>MAX_DC ? (
                      <div className="st-req-info st-req-invalid">Сумма заявки слишком большая.</div>
                    ) : cost>(member?.balance??0) ? (
                      <div className="st-req-info st-req-invalid">Недостаточно Dark Coin.</div>
                    ) : (
                      <div className="st-req-caption">Останется {dc((member?.balance??0)-cost)} DC после оплаты.</div>
                    )}
                  </>
                )}
              </div>
              <p className="st-req-caption">1 DC = 2 Cubix · 100 Cubix = 50 DC. Цена позиции берётся из каталога, не рассчитывается из этой подсказки.</p>
            </>
          )}
          <label className="st-field">
            <span>{definition.description} (обязательно)</span>
            <textarea required rows={3} maxLength={4000} value={String(modal.value.description||"")} onChange={e=>setValue("description",e.target.value)} placeholder={definition.placeholder}/>
          </label>
        </>
      )}
    </div>
  );
}
