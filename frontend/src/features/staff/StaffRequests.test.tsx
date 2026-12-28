// @vitest-environment jsdom
import React,{useState} from "react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import type {Data,Member,StaffRequest} from "./api";
import {initialFilters} from "./model";
import {StaffRequests} from "./StaffRequests";
import {StaffDialog,type Modal} from "./StaffDialog";
import {requestError,requestPayload,purchaseUnavailable,itemsFor,dcTotalIsWhole,dcTotal} from "./staffRequestsModel";

const own:Member={id:"ht:mine",nick:"Vlad",server:"HiTech",role:"Хелпер",source_role:"Хелпер",started:"2026-11-15",warnings:0,oral:0,
  plus:0,minus:0,balance:10,active:true,promotion_date:"2026-12-06",review_removal:false};
const other:Member={...own,id:"ht:other",nick:"Alex"};
const pending:StaffRequest={id:"purchase-1",member_id:other.id,kind:"purchase",description:"Предмет × 2",status:"pending",created:"2026-12-25",decision:"",cost_dc:5};
const weekly:StaffRequest={id:"weekly-1",member_id:other.id,kind:"weekly",description:"Отчёт за неделю",status:"pending",created:"2026-12-24",decision:"",details:{period_start:"2026-12-20"}};
const sample:Data={root:false,revision:1,permissions:["staff:request"],managed_servers:[],own:[own.id],members:[own,other],events:[],requests:[],items:[
  {id:"fraction",name:"Дробная цена",active:true,reference:"id-1",kind:"nei",server_id:"hitech",price:2.5},
  {id:"service",name:"Премиум",active:true,reference:"premium",kind:"premium",server_id:"hitech",price:4},
  {id:"mobile-only",name:"Мобильная позиция",active:true,reference:"cannot-buy",kind:"nei",server_id:"hitech-mobile",price:1},
  {id:"inactive",name:"Скрытая позиция",active:false,reference:"inactive",price:1},
],settings:null,sync:null};

function Harness({data=sample,change=vi.fn().mockResolvedValue(undefined)}:{data?:Data;change?:(op:string,value:unknown)=>Promise<void>}) {
  const [f,setF]=useState(initialFilters);
  const [modal,setModal]=useState<Modal|null>(null);
  return <section className="staff-page"><StaffRequests data={data} f={f} setF={setF} setModal={setModal}/>
    <StaffDialog data={data} modal={modal} setModal={setModal} busy={false} error="" change={change}
      setValue={(key,val)=>setModal(old=>old?{...old,value:{...old.value,[key]:val}}:null)}/></section>;
}
afterEach(cleanup);
const button=(name:string)=>screen.getByRole("button",{name}) as HTMLButtonElement;
const byLabel=(name:string)=>(screen.getByLabelText(name) as HTMLInputElement);
const fill=(name:string,value:string)=>fireEvent.change(byLabel(name),{target:{value}});
const choose=(kind:string)=>{fireEvent.click(button("+ Новая заявка"));fill("Тип заявки",kind);};

describe("Personnel request creation",()=>{
  it("shows conditions only after choosing a type and sends structured optional details",()=>{
    const change=vi.fn().mockResolvedValue(undefined);render(<Harness change={change}/>);
    fireEvent.click(button("+ Новая заявка"));
    expect(screen.queryByText("Что необходимо")).toBeNull();
    expect(button("Отправить заявку").disabled).toBe(true);
    fill("Тип заявки","leave");
    expect(screen.getByText("Что необходимо")).toBeTruthy();
    fill("Причина отсутствия (обязательно)","Семейные обстоятельства");
    fill("Начало периода","2026-12-28");
    fill("Конец периода","2026-12-27");
    expect(button("Отправить заявку").disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("раньше");
    fill("Конец периода","2026-12-30");
    expect(button("Отправить заявку").disabled).toBe(false);
    fireEvent.click(button("Отправить заявку"));
    expect(change).toHaveBeenCalledWith("request",{
      member_id:own.id,kind:"leave",description:"Семейные обстоятельства",
      details:{period_start:"2026-12-28",period_end:"2026-12-30"},
    });
  });
  it("filters purchases to employee server and rejects a fractional total until chosen quantity yields whole DC",()=>{
    const change=vi.fn().mockResolvedValue(undefined);render(<Harness change={change}/>);
    choose("purchase");
    fill("Комментарий к покупке (обязательно)","Для комплекта");
    expect(screen.getByText(/1 DC = 2 Cubix · 100 Cubix = 50 DC/)).toBeTruthy();
    expect(screen.queryByRole("option",{name:/Мобильная позиция/})).toBeNull();
    expect(screen.queryByRole("option",{name:/Скрытая позиция/})).toBeNull();
    fill("Позиция каталога","fraction");
    expect(screen.getByText(/Стоимость должна быть в целых DC/)).toBeTruthy();
    expect(button("Отправить заявку").disabled).toBe(true);
    fill("Количество","2");
    expect(screen.getByText("5 DC")).toBeTruthy();
    expect(button("Отправить заявку").disabled).toBe(false);
    fireEvent.click(button("Отправить заявку"));
    expect(change).toHaveBeenCalledWith("request",{
      member_id:own.id,kind:"purchase",description:"Для комплекта",details:{},item_id:"fraction",quantity:2,
    });
  });
  it("service quantity stays one and forged quantity or wrong-server item is denied",()=>{
    render(<Harness/>);choose("purchase");fill("Позиция каталога","service");
    expect(screen.getByText("Количество: 1 (услуга)")).toBeTruthy();
    expect(screen.queryByLabelText("Количество")).toBeNull();
    const forged={member_id:own.id,kind:"purchase",description:"Test",item_id:"service",quantity:2};
    expect(requestError(sample,forged)).toContain("количество");
    expect(requestError(sample,{...forged,item_id:"mobile-only",quantity:1})).toContain("позицию");
    expect(itemsFor(sample,own).map(i=>i.id)).toEqual(["fraction","service"]);
  });
  it("does not grant creation to root without an own profile or missing permission",()=>{
    render(<Harness data={{...sample,root:true,own:[]}}/>);
    expect(screen.queryByRole("button",{name:"+ Новая заявка"})).toBeNull();
    expect(screen.getByText(/активный привязанный профиль/)).toBeTruthy();
    cleanup();render(<Harness data={{...sample,permissions:[]}}/>);
    expect(screen.queryByRole("button",{name:"+ Новая заявка"})).toBeNull();
  });
  it("restricts purchase for Админ but not Мл.Админ and rejects a forged requester",()=>{
    const manager={...own,role:"Админ"}, data={...sample,members:[manager,other]};
    render(<Harness data={data}/>);fireEvent.click(button("+ Новая заявка"));
    const purchase=screen.getByRole("option",{name:"Покупка за DC (недоступно)"}) as HTMLOptionElement;
    expect(purchase.disabled).toBe(true);
    expect(purchaseUnavailable(sample,{...own,role:"Мл.Админ"})).toBe("");
    expect(requestError(sample,{member_id:other.id,kind:"weekly",description:"Forged"})).toContain("профиль");
  });
  it("agrees with backend Decimal for fractional catalog prices, with no silent rounding",()=>{
    expect(dcTotal(.075,40)).toBe(3);
    expect(dcTotalIsWhole(.075,40)).toBe(true);
    expect(dcTotalIsWhole(1.000000001,1)).toBe(false);
    expect(dcTotalIsWhole(.1,10)).toBe(true);
  });
  it("never uses the selected server grant for a denied second-server profile",()=>{
    const mobile={...own,id:"mobile:mine",nick:"Vlad Mobile",server:"HiTech-Mobile"};
    const scoped={...sample,own:[own.id,mobile.id],members:[own,mobile],server_permissions:{"HiTech":["tab:staff","staff:request"],"HiTech-Mobile":["tab:staff"]}};
    render(<Harness data={scoped}/>);
    fireEvent.click(button("+ Новая заявка"));
    expect(screen.getByText(/От Vlad · HiTech/)).toBeTruthy();
    expect(screen.queryByLabelText("Профиль сотрудника")).toBeNull();
    expect(requestError(scoped,{member_id:mobile.id,kind:"weekly",description:"Forged"})).toContain("Нет права");
  });
  it("cleans stale details and item fields when changing type",()=>{
    expect(requestPayload({kind:"weekly",member_id:own.id,description:" Test ",details:{period_start:"2026-12-10",player_nick:"Other"},item_id:"fraction",quantity:4})).toEqual(
      {kind:"weekly",member_id:own.id,description:"Test",details:{period_start:"2026-12-10"}});
  });
});

describe("Manual review and request filters",()=>{
  const manager:Data={...sample,permissions:["staff:review"],requests:[pending,weekly],managed_servers:["HiTech"]};
  it("exposes only permitted review actions and never submits without explicit reason",()=>{
    const change=vi.fn().mockResolvedValue(undefined);render(<Harness data={manager} change={change}/>);
    const purchase=screen.getByText("Предмет × 2").closest("article") as HTMLElement;
    expect(within(purchase).queryByRole("button",{name:"Одобрить"})).toBeNull();
    expect(within(purchase).getByText(/нужно право изменения баланса/)).toBeTruthy();
    fireEvent.click(within(purchase).getByRole("button",{name:"Отклонить"}));
    expect(button("Подтвердить отказ").disabled).toBe(true);
    fill("Причина решения (обязательно)","Нет оснований");
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(button("Подтвердить отказ"));
    expect(change).toHaveBeenCalledWith("review",{id:"purchase-1",status:"rejected",reason:"Нет оснований"});
  });
  it("shows explicit local debit warning with approval permission",()=>{
    render(<Harness data={{...manager,permissions:["staff:review","staff:balance"]}}/>);
    const purchase=screen.getByText("Предмет × 2").closest("article") as HTMLElement;
    fireEvent.click(within(purchase).getByRole("button",{name:"Одобрить"}));
    expect(screen.getByText(/не выдаётся в игре автоматически/)).toBeTruthy();
    expect(button("Подтвердить одобрение").disabled).toBe(true);
  });
  it("filters type/status/search and provides a functional empty reset",()=>{
    render(<Harness data={manager}/>);
    fill("Тип","weekly");
    expect(screen.queryByText("Предмет × 2")).toBeNull();
    expect(screen.getByText("Отчёт за неделю")).toBeTruthy();
    fill("Статус","approved");
    expect(screen.getByText("Нет заявок по выбранным фильтрам")).toBeTruthy();
    fireEvent.click(button("Сбросить фильтры"));
    expect(screen.getByText("Предмет × 2")).toBeTruthy();
    fill("Поиск","Alex");
    expect(screen.getByText("Отчёт за неделю")).toBeTruthy();
  });
  it("manager may not review own request without root",()=>{
    render(<Harness data={{...manager,requests:[{...pending,member_id:own.id}]}}/>);
    expect(screen.queryByRole("button",{name:"Отклонить"})).toBeNull();
  });
});
