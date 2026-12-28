import { useEffect, useRef, useState, type ReactNode } from "react";
import { MachineItemPicker } from "../machines/MachineItemPicker";
import { itemRaw, type MachineCatalogItem, type MachineItemValue } from "../machines/model";
import * as api from "./api";
import "./staff-shop.css";

export const staffProductTypes = {
  manual: { title: "Свой предмет", short: "Свой", icon: "◇", note: "Название и цена вручную" },
  nei: { title: "Предмет NEI", short: "NEI", icon: "▦", note: "Точный вариант из каталога" },
  kitstart: { title: "Китстарт", short: "Китстарт", icon: "🎁", note: "Стартовый набор" },
  battlepass: { title: "Battle Pass", short: "Battle Pass", icon: "★", note: "Обычный пропуск" },
  premium: { title: "Battle Pass Premium", short: "Premium", icon: "✦", note: "Премиум-пропуск" },
  premium_plus: { title: "Battle Pass Premium+", short: "Premium+", icon: "✧", note: "Улучшенный пропуск" },
} as const;
export type StaffProductKind = keyof typeof staffProductTypes;
export type StaffShopContext = {
  catalog: readonly MachineCatalogItem[];
  renderIcon: (raw: string) => ReactNode;
  serverId?: string;
};
type Props = StaffShopContext & {
  value: Record<string, unknown>;
  setValue: (key:string, value:unknown) => void;
};

export function staffProductKind(value: unknown): StaffProductKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(staffProductTypes, value)
    ? value as StaffProductKind : "manual";
}
export const staffServerLabel = (id: unknown) =>
  id === "hitech" ? "HiTech" : id === "hitech-mobile" ? "HiTech Mobile" : String(id || "");
export const staffPriceText = (price: number) => Number(price).toLocaleString("ru-RU", {maximumFractionDigits:20});
const validManualPrice=(p:unknown)=>typeof p==="number"&&Number.isSafeInteger(p)&&p>0;
const validCubixPrice=(p:unknown)=>typeof p==="number"&&Number.isFinite(p)&&p>0&&p<999999;

export function canSaveStaffItem(value:Record<string,unknown>,serverId?:string):boolean {
  const kind=staffProductKind(value.kind);
  if (!String(value.name||"").trim()||!String(value.reference||"").trim()) return false;
  if(kind!=="nei")return validManualPrice(value.price);
  if(!serverId||value.server_id!==serverId||typeof value.raw!=="string"||!value.raw||
    value.quote_pending||value.quote_error||value.quote_restricted)return false;
  if(value.price_source==="cubix")return validCubixPrice(value.cubix_price)&&value.price===Number(value.cubix_price)/2&&Number(value.price)>0;
  return value.price_source==="manual"&&validManualPrice(value.price);
}

function asString(value:unknown){return value==null?"":String(value);}
const noServer="Сначала выберите сервер HiTech или HiTech Mobile.";
// Only this editor writes the form fields. Exact identities and quotes are
// validated again by backend; no game or Google Sheets mutations.
export function StaffItemEditor({value,setValue,catalog,renderIcon,serverId}:Props) {
  const kind=staffProductKind(value.kind);
  const [picking,setPicking]=useState(false);
  const sequence=useRef(0);
  const currentServer=useRef(serverId);currentServer.current=serverId;
  useEffect(()=>()=>{sequence.current++;},[]);
  const pending=!!value.quote_pending;
  const serverMismatch=kind==="nei"&&!!value.server_id&&value.server_id!==serverId;
  const raw=typeof value.raw==="string"?value.raw:"";
  const setFields=(fields:Record<string,unknown>)=>Object.entries(fields).forEach(([k,v])=>setValue(k,v));

  function changeKind(next:StaffProductKind) {
    if(next===kind)return;
    sequence.current++;setPicking(false);
    const service=next!=="manual"&&next!=="nei";
    setFields({kind:next,name:service?staffProductTypes[next].title:"",reference:service?next:"",
      price:"",server_id:null,raw:"",registry_name:"",meta:null,nbt:null,
      price_source:"manual",cubix_price:null,price_revision:null,price_updated_at:null,
      quote_reason:"",quote_pending:false,quote_error:"",quote_restricted:false});
  }

  async function getQuote(selectedRaw:string) {
    const server=serverId;
    if(!server||serverMismatch)return;
    const token=++sequence.current;
    const isCurrent=()=>token===sequence.current&&currentServer.current===server;
    // Never leave stale price or NBT in the form while another item is quoted.
    setFields({raw:selectedRaw,reference:selectedRaw,server_id:server,
      name:catalog.find(i=>i.raw===selectedRaw)?.title||"",registry_name:"",meta:null,nbt:null,
      price:"",price_source:"manual",cubix_price:null,price_revision:null,price_updated_at:null,
      quote_pending:true,quote_error:"",quote_reason:"",quote_restricted:false});
    try {
      const q=await api.quoteItem(selectedRaw);
      if(!isCurrent())return;
      if(q.server_id!==server||q.raw!==selectedRaw)throw new Error("Сервер или вариант NEI изменился. Выберите предмет заново.");
      const automatic=q.status==="exact"&&q.price_dc!=null && validCubixPrice(q.cubix_price) &&
        q.price_dc===Number(q.cubix_price)/2&&q.price_dc>0;
      const restricted=q.status==="restricted";
      if(q.price_dc!=null&&!automatic&&!restricted)throw new Error("Не удалось подтвердить точную цену DC. Повторите проверку.");
      setFields({name:q.name,reference:q.raw,server_id:q.server_id,raw:q.raw,
        registry_name:q.registry_name,meta:q.meta,nbt:q.nbt,
        price_source:automatic?"cubix":"manual",price:automatic?q.price_dc:"",
        cubix_price:automatic?q.cubix_price:null,price_revision:q.price_revision,
        price_updated_at:q.price_updated_at,quote_reason:q.reason||"",
        quote_pending:false,quote_error:"",quote_restricted:restricted});
    } catch(e) {
      if(isCurrent())setFields({quote_pending:false,quote_error:(e as Error).message||"Не удалось проверить предмет."});
    }
  }
  function chooseItem(item:MachineItemValue) {
    setPicking(false);
    void getQuote(itemRaw(item));
  }

  const showManualPrice=kind!=="nei" || (!!raw&&!pending&&!serverMismatch&&!value.quote_error&&!value.quote_restricted&&value.price_source!=="cubix");
  return <div className="staff-item-editor">
    <fieldset className="staff-product-fieldset">
      <legend>Что продаём?</legend>
      <div className="staff-product-types">
        {(Object.keys(staffProductTypes) as StaffProductKind[]).map(type=>{
          const info=staffProductTypes[type];
          return <button type="button" className="staff-type-option" aria-pressed={kind===type} onClick={()=>changeKind(type)} key={type}>
            <span className="staff-type-icon" aria-hidden="true">{info.icon}</span>
            <span><strong>{info.title}</strong><small>{info.note}</small></span>
          </button>;
        })}
      </div>
    </fieldset>
    {kind==="nei"?<>
      <section className="staff-nei-selection">
        <div className="staff-nei-head"><strong>Связанный предмет</strong>{serverId&&<span className="staff-shop-tag">{staffServerLabel(serverId)}</span>}</div>
        {raw&&<div className="staff-nei-preview">
          <span className="staff-product-art">{!serverMismatch?(renderIcon(raw)||"◇"):"◇"}</span>
          <div className="staff-nei-identity"><strong>{asString(value.name)||"Проверка предмета…"}</strong><small>{staffServerLabel(value.server_id)}</small>
            <details><summary>ID, метаданные и NBT</summary><code>{raw}</code></details>
          </div>
        </div>}
        {serverMismatch&&<p role="alert" className="st-error">Этот предмет относится к {staffServerLabel(value.server_id)}. Переключите сервер для редактирования.</p>}
        <button type="button" disabled={!serverId||serverMismatch||!catalog.length} className="staff-nei-picker-button" onClick={()=>setPicking(true)}>
          {raw?"Выбрать другой предмет":"Выбрать из NEI"}
        </button>
        {!serverId?<small>{noServer}</small>:!catalog.length?<small>Каталог выбранного сервера ещё не загружен.</small>:null}
        {!!raw&&!serverMismatch&&!pending&&<button type="button" className="staff-quiet-button" onClick={()=>void getQuote(raw)}>Проверить цену заново</button>}
      </section>
      {pending?<div className="staff-price-panel" role="status">Проверяем точный предмет и цену…</div>:null}
      {!!value.quote_error&&!pending?<div role="alert" className="st-error">{asString(value.quote_error)}. Повторите проверку.</div>:null}
      {!!value.quote_restricted&&!pending?<div role="alert" className="st-error">Продажа ограничена сервером. Этот товар нельзя выставить. {asString(value.quote_reason)}</div>:null}
      {raw&&!serverMismatch&&!pending&&!value.quote_error&&!value.quote_restricted&&value.price_source==="cubix"&&<div className="staff-price-panel">
        <small>Цена из каталога {staffServerLabel(value.server_id)}</small>
        <div className="staff-price-equation"><span>{staffPriceText(Number(value.cubix_price))} кубиксов</span><span>÷ 2</span><strong>{staffPriceText(Number(value.price))} DC</strong></div>
        <small>{value.price_updated_at?"Обновлено: "+asString(value.price_updated_at)+" · ":""}1 DC = 2 кубикса</small>
        {!Number.isInteger(Number(value.price))&&<small>Цена за единицу сохранена без округления. Заявка должна составлять целое количество DC.</small>}
      </div>}
      {showManualPrice&&<div className="staff-price-panel"><strong>Подтверждённой цены в кубиксах нет</strong><small>{asString(value.quote_reason)||"Введите цену в даркоинах вручную."}</small></div>}
    </>:<>
      <label className="st-field"><span>Название товара</span><input required value={asString(value.name)} onChange={e=>setValue("name",e.target.value)} placeholder="Как увидит сотрудник"/></label>
      <label className="st-field"><span>{kind==="manual"?"ID или код предмета":"Код услуги / набора"}</span><input required value={asString(value.reference)} onChange={e=>setValue("reference",e.target.value)} placeholder={kind==="manual"?"Например, iron_ingot":"Например, kitstart"}/></label>
    </>}
    {showManualPrice&&<label className="st-field staff-price-input"><span>Цена за единицу (DC)</span><input type="number" inputMode="numeric" min="1" step="1" required value={asString(value.price)} onChange={e=>setValue("price",e.currentTarget.value===""?"":e.currentTarget.valueAsNumber)} placeholder="Введите цену вручную"/></label>}
    <label className="staff-availability"><div><strong>Доступен для заявок</strong><small>{value.active?"Сотрудники увидят товар в каталоге.":"Товар останется в архиве, новые заявки недоступны."}</small></div>
      <input type="checkbox" checked={!!value.active} onChange={e=>setValue("active",e.target.checked)}/></label>
    {picking&&<MachineItemPicker catalog={catalog} renderIcon={renderIcon} catalogOnly onPick={chooseItem} onClose={()=>setPicking(false)}/>}
  </div>;
}
