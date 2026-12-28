import { useMemo, useState } from "react";
import type { Data, Item } from "./api";
import * as api from "./api";
import type { Modal } from "./StaffDialog";
import {
  staffProductKind, staffProductTypes, staffServerLabel, staffPriceText,
  type StaffProductKind, type StaffShopContext,
} from "./StaffItemEditor";
import "./staff-shop.css";

type Category = "all" | "items" | "kits" | "passes";
type Availability = "all" | "active" | "archived";
const categories: { id: Category; title: string }[] = [
  { id: "all", title: "Все" },
  { id: "items", title: "Предметы" },
  { id: "kits", title: "Китстарты" },
  { id: "passes", title: "Battle Pass" },
];
function productCategory(kind: StaffProductKind): Category {
  return kind==="manual"||kind==="nei"?"items":kind==="kitstart"?"kits":"passes";
}
const memberServer=(server:string)=>server.toLowerCase().replace(/[^a-z0-9]/g,"");
function purchaseMember(data:Data,item:Item):string|undefined {
  const match=staffProductKind(item.kind)==="nei";
  return data.own.find(id=>{
    const member=data.members.find(m=>m.id===id);
    return member&&member.active&&api.allows(data,"staff:request",member.server)
      &&(!match||memberServer(member.server)===memberServer(item.server_id||""));
  });
}
type Props = {
  data: Data;
  setModal: (v: Modal | null) => void;
} & Partial<StaffShopContext>;

export function StaffItems({ data, setModal, renderIcon=()=>null, catalog, serverId }: Props) {
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState<Category>("all");
  const [availability,setAvailability]=useState<Availability>("all");
  const visible=useMemo(()=>data.items.filter(item=>data.root||item.active),[data.items,data.root]);
  const filtered=useMemo(()=>{
    const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return visible.filter(item=>{
      const kind=staffProductKind(item.kind);
      const search=[item.name,item.reference,item.raw||"",staffProductTypes[kind].title,staffServerLabel(item.server_id)].join(" ").toLocaleLowerCase();
      return (category==="all"||productCategory(kind)===category)&&
        (!data.root||availability==="all"||(availability==="active"?item.active:!item.active))&&
        words.every(word=>search.includes(word));
    });
  },[visible,query,category,availability,data.root]);
  const exactCatalog=useMemo(()=>new Set((catalog||[]).map(item=>item.raw)),[catalog]);
  const makeNew=()=>setModal({type:"item",title:"Добавить товар",value:{
    name:"",reference:"",kind:"manual",price:"",price_source:"manual",active:true,
  }});
  return <section className="staff-shop">
    <div className="st-section-head staff-shop-heading">
      <div>
        <span className="staff-shop-eyebrow">Локальный магазин</span>
        <h2>Каталог за даркоины</h2>
      </div>
      {data.root&&<button type="button" className="st-primary" onClick={makeNew}>+ Добавить товар</button>}
    </div>
    <p className="st-muted staff-shop-description">Предметы, китстарты и пропуски. Каталог принимает только заявки, не выдаёт покупки в игре и не изменяет Google-таблицу.</p>
    <div className="staff-shop-toolbar">
      <label className="staff-shop-search">
        <span className="staff-shop-sr">Поиск товаров</span>
        <span aria-hidden="true">⌕</span>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название, ID, сервер"/>
      </label>
      {data.root&&<label className="staff-shop-availability-filter">
        <span className="staff-shop-sr">Доступность товара</span>
        <select value={availability} onChange={e=>setAvailability(e.target.value as Availability)}>
          <option value="all">Любая доступность</option>
          <option value="active">Доступны</option>
          <option value="archived">Архив</option>
        </select>
      </label>}
    </div>
    <div className="staff-shop-filters" role="group" aria-label="Категории товаров">
      {categories.map(({id,title})=><button type="button" key={id} aria-pressed={category===id} onClick={()=>setCategory(id)}>{title}</button>)}
    </div>
    <div className="staff-shop-results">
      <small role="status">Найдено: {filtered.length} из {visible.length}</small>
      {(query||category!=="all"||availability!=="all")&&<button type="button" className="staff-quiet-button" onClick={()=>{setQuery("");setCategory("all");setAvailability("all")}}>Сбросить фильтры</button>}
    </div>
    {!filtered.length?<div className="staff-shop-empty">
      <span className="staff-shop-empty-icon" aria-hidden="true">◇</span>
      <strong>{visible.length?"Нет подходящих товаров":"Каталог ещё пуст"}</strong>
      <small>{visible.length?"Попробуйте другую категорию или поисковый запрос.":data.root?"Добавьте свой первый предмет или услугу.":"Доступные товары появятся здесь."}</small>
      {!visible.length&&data.root&&<button type="button" onClick={makeNew}>Добавить первый товар</button>}
    </div>:<div className="staff-shop-grid">
      {filtered.map(item=>{
        const kind=staffProductKind(item.kind),product=staffProductTypes[kind];
        const memberId=purchaseMember(data,item);
        const exactIcon=kind==="nei"&&item.server_id===serverId&&!!item.raw&&exactCatalog.has(item.raw)
          ?renderIcon(item.raw):null;
        return <article className="staff-shop-card" data-active={item.active} key={item.id}>
          <div className="staff-card-header">
            <span className="staff-product-art" aria-hidden="true">{exactIcon||product.icon}</span>
            <div className="staff-card-title">
              <strong>{item.name}</strong>
              <div className="staff-card-tags"><small className="staff-shop-tag">{product.short}</small>
                {kind==="nei"&&item.server_id&&<small className="staff-shop-tag">{staffServerLabel(item.server_id)}</small>}
              </div>
            </div>
            <span className={"staff-stock "+(item.active?"staff-stock-active":"staff-stock-archived")}>{item.active?"Доступен":"Архив"}</span>
          </div>
          <small className="staff-card-reference" title={item.reference}>{item.reference}</small>
          <div className="staff-card-price">
            <div><small>За единицу</small><strong>{staffPriceText(item.price)} <span>DC</span></strong></div>
            {kind==="nei"&&item.price_source==="cubix"&&typeof item.cubix_price==="number"&&<small className="staff-price-source">{staffPriceText(item.cubix_price)} кубиксов ÷ 2</small>}
            {(kind!=="nei"||item.price_source!=="cubix")&&<small className="staff-price-source">Ручная цена</small>}
          </div>
          {(data.root||(memberId&&item.active))&&<div className="staff-card-actions">
            {data.root&&<button type="button" onClick={()=>setModal({type:"item",title:"Редактировать товар",value:{...item,kind}})}>Правка</button>}
            {item.active&&memberId&&<button type="button" className="st-primary" onClick={()=>setModal({
              type:"request",title:"Заявка на покупку",
              value:{member_id:memberId,kind:"purchase",item_id:item.id,quantity:1,description:"Покупка: "+item.name}
            })}>Заявка</button>}
          </div>}
        </article>;
      })}
    </div>}
  </section>;
}
