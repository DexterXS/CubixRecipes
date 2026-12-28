// @vitest-environment jsdom
import React,{useState} from "react";
import {describe,it,expect,vi,beforeEach} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup,within} from "@testing-library/react";
import {StaffItemEditor,canSaveStaffItem} from "./StaffItemEditor";
import {StaffItems} from "./StaffItems";
import * as api from "./api";
import type {Data,ItemQuote,Item} from "./api";

vi.mock("./api",async(load)=>({...await load<typeof import("./api")>(),quoteItem:vi.fn()}));
const raw='<example:item:2>.withTag({value:4})';
const catalog=[{raw,title:"Точный предмет",searchText:"предмет example"},{raw:"<minecraft:stone>",title:"Камень",searchText:"stone камень"}];
const quote:ItemQuote={raw,name:"Точный предмет",registry_name:"example:item",meta:2,nbt:"{value:4}",server_id:"hitech",cubix_price:100,price_dc:50,price_revision:3,price_updated_at:"2026-12-27",status:"exact"};
const init:Record<string,unknown>={kind:"manual",name:"",reference:"",price:"",active:true};
function Harness({initial=init,serverId="hitech"}:{initial?:Record<string,unknown>,serverId?:string}) {
 const [value,setValue]=useState(initial);
 return <><StaffItemEditor value={value} setValue={(k,v)=>setValue(prev=>({...prev,[k]:v}))} catalog={catalog} serverId={serverId} renderIcon={r=><span data-testid="atlas-icon">{r}</span>}/>
  <button type="button" disabled={!canSaveStaffItem(value,serverId)}>Сохранить</button>
  <output data-testid="state">{JSON.stringify(value)}</output></>;
}
const state=()=>JSON.parse(screen.getByTestId("state").textContent||"{}");
const choose=async()=>{
 fireEvent.click(screen.getByRole("button",{name:/Предмет NEI/}));
 fireEvent.click(screen.getByRole("button",{name:"Выбрать из NEI"}));
 fireEvent.change(screen.getByRole("textbox",{name:"Поиск по названию или ID"}),{target:{value:"точный"}});
 fireEvent.click(screen.getByRole("button",{name:/Точный предмет/}));
};
beforeEach(()=>{cleanup();vi.clearAllMocks();});
describe("Staff product editor",()=>{
 it("selects an exact scoped item, preserves raw/meta/NBT, quotes Cubix/2 and uses atlas",async()=>{
  vi.mocked(api.quoteItem).mockResolvedValue(quote);
  render(<Harness/>);await choose();
  await screen.findByText("50 DC");expect(screen.getByText("100 кубиксов")).toBeTruthy();expect(screen.getByText("÷ 2")).toBeTruthy();
  expect(api.quoteItem).toHaveBeenCalledWith(raw);expect(state()).toMatchObject({kind:"nei",raw,reference:raw,meta:2,nbt:"{value:4}",server_id:"hitech",price:50,price_source:"cubix"});
  expect(screen.getByTestId("atlas-icon").textContent).toBe(raw);expect((screen.getByRole("button",{name:"Сохранить"}) as HTMLButtonElement).disabled).toBe(false);
 });
 it("does not invent missing price; permits explicit manual amount",async()=>{
  vi.mocked(api.quoteItem).mockResolvedValue({...quote,status:"unknown",cubix_price:null,price_dc:null,reason:"Цена не найдена"});
  render(<Harness/>);await choose();await screen.findByText("Цена не найдена");
  const input=screen.getByLabelText("Цена за единицу (DC)") as HTMLInputElement;expect(input.value).toBe("");
  expect((screen.getByRole("button",{name:"Сохранить"}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(input,{target:{value:"24"}});expect(state()).toMatchObject({price:24,price_source:"manual"});expect((screen.getByRole("button",{name:"Сохранить"}) as HTMLButtonElement).disabled).toBe(false);
 });
 it("blocks restricted quotes, including archived item",async()=>{
  vi.mocked(api.quoteItem).mockResolvedValue({...quote,status:"restricted",cubix_price:null,price_dc:null,reason:"Запрещено"});
  render(<Harness/>);await choose();await screen.findByRole("alert");expect(screen.queryByLabelText("Цена за единицу (DC)")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));expect((screen.getByRole("button",{name:"Сохранить"}) as HTMLButtonElement).disabled).toBe(true);
 });
 it("keeps fractional NEI exact and rejects stale server or pending",async()=>{
  vi.mocked(api.quoteItem).mockResolvedValue({...quote,cubix_price:1,price_dc:.5});
  render(<Harness/>);await choose();await screen.findByText("0,5 DC");
  expect(canSaveStaffItem(state(),"hitech")).toBe(true);expect(canSaveStaffItem(state(),"hitech-mobile")).toBe(false);
  expect(canSaveStaffItem({...state(),quote_pending:true},"hitech")).toBe(false);
 });
 it("starts six different product types with service presets and preserves legacy old price",()=>{
  render(<Harness initial={{name:"Старый товар",reference:"old",price:15,active:true}}/>);
  expect((screen.getByLabelText("Цена за единицу (DC)") as HTMLInputElement).value).toBe("15");
  expect(canSaveStaffItem(state(),"hitech")).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:/Battle Pass Premium\+ Улучшенный/}));
  expect(state()).toMatchObject({kind:"premium_plus",name:"Battle Pass Premium+",reference:"premium_plus",price:"",raw:""});
  fireEvent.change(screen.getByLabelText("Цена за единицу (DC)"),{target:{value:"100"}});
  expect(canSaveStaffItem(state(),"hitech")).toBe(true);
 });
 it("late quote cannot overwrite another product kind",async()=>{
  let resolve!: (q:ItemQuote)=>void;
  vi.mocked(api.quoteItem).mockImplementation(()=>new Promise(r=>{resolve=r}));
  render(<Harness/>);await choose();await screen.findByText("Проверяем точный предмет и цену…");
  fireEvent.click(screen.getByRole("button",{name:/Китстарт/}));resolve(quote);
  await waitFor(()=>expect(state()).toMatchObject({kind:"kitstart",price:"",name:"Китстарт"}));
 });
});

const items:Item[]=[
 {id:"a", name:"Legacy",reference:"old",price:15,active:true},
 {id:"b", name:"Камень",reference:"stone",kind:"nei",server_id:"hitech",raw:"<minecraft:stone>",price_source:"cubix",cubix_price:100,price:50,active:true},
 {id:"c", name:"Mobile item",reference:"mobile",kind:"nei",server_id:"hitech-mobile",raw,price:11,active:true},
 {id:"d", name:"Китстарт",reference:"kitstart",kind:"kitstart",price:4,active:false},
];
const data:Data={revision:1,root:false,managed_servers:[],own:["h"],members:[{id:"h",nick:"h",server:"HiTech",role:"Хелпер",source_role:"Хелпер",started:"",warnings:0,oral:0,plus:0,minus:0,balance:100,active:true,promotion_date:null,review_removal:false}],events:[],requests:[],items,settings:null,sync:null};
describe("Staff catalog",()=>{
 it("filters and hides archive from non-root; never requests an NEI item from the wrong server",()=>{
  const modal=vi.fn();
  render(<StaffItems data={data} setModal={modal} catalog={catalog} renderIcon={()=>null} serverId="hitech"/>);
  expect(screen.queryByText("Китстарт",{selector:"strong"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Правка"})).toBeNull();
  const mobileCard=screen.getByText("Mobile item").closest("article")!;
  expect(within(mobileCard).queryByRole("button",{name:"Заявка"})).toBeNull();
  const pc=screen.getByText("Камень").closest("article")!;
  fireEvent.click(within(pc).getByRole("button",{name:"Заявка"}));expect(modal).toHaveBeenCalledWith(expect.objectContaining({type:"request",value:expect.objectContaining({member_id:"h",item_id:"b"})}));
  fireEvent.change(screen.getByRole("searchbox",{name:"Поиск товаров"}),{target:{value:"legacy"}});
  expect(screen.queryByText("Mobile item")).toBeNull();expect(screen.getByText("Legacy")).toBeTruthy();
 });
 it("allows root to archive-filter and edit, but doesn't change legacy price",()=>{
  const modal=vi.fn();render(<StaffItems data={{...data,root:true}} setModal={modal}/>);
  fireEvent.change(screen.getByRole("combobox",{name:"Доступность товара"}),{target:{value:"archived"}});
  expect(screen.queryByText("Legacy")).toBeNull();expect(screen.getByText("Китстарт",{selector:"strong"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Правка"}));expect(modal.mock.calls[0][0].value.price).toBe(4);
 });
});
