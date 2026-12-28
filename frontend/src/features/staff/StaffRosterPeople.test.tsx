// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { StaffPage } from "./StaffPage";
import { groupRosterMembers } from "./model";
import * as api from "./api";
import type { Data, Member } from "./api";

vi.mock("./api", async (load) => ({...await load<typeof import("./api")>(),load:vi.fn(),mutate:vi.fn(),online:vi.fn()}));
const pc:Member={id:"HiTech:sample",nick:"Sample",server:"HiTech",role:"Модератор",source_role:"Модератор",started:"2026-01-01",warnings:1,oral:2,balance:123,active:true,plus:0,minus:0,promotion_date:null,review_removal:false,roster_group:"nick:sample"};
const mobile:Member={...pc,id:"HiTech-Mobile:sample",nick:"sAMPLE",server:"HiTech-Mobile",role:"Хелпер",source_role:"Хелпер",warnings:0,oral:1,balance:456};
const other:Member={...pc,id:"HiTech:other",nick:"Other",roster_group:"nick:other"};
const fixture:Data={revision:1,root:true,managed_servers:[],own:[],members:[pc,mobile,other],events:[
 {id:"pc",member_id:pc.id,nick:pc.nick,day:"2026-12-25",date_label:"2026-12-25",kind:"Устник",description:"PC history",actor:"Admin",source:"sheet"},
 {id:"mobile",member_id:mobile.id,nick:mobile.nick,day:"2026-12-25",date_label:"2026-12-25",kind:"Устник",description:"Mobile history",actor:"Admin",source:"sheet"},
],requests:[],items:[],settings:null,sync:null};

beforeEach(()=>{vi.clearAllMocks();vi.mocked(api.load).mockResolvedValue(fixture);});
afterEach(cleanup);

describe("Grouped staff cards",()=>{
 it("shows one nickname and independent server roles, discipline and wallets, counts people / positions",async()=>{
  render(<StaffPage/>);
  const card=await screen.findByRole("article",{name:"Сотрудник Sample"});
  expect(screen.getAllByRole("article")).toHaveLength(2);
  expect(within(card).getByText("Sample")).toBeTruthy();
  expect(within(card).queryByText("sAMPLE")).toBeNull();
  const pcRow=within(card).getByRole("button",{name:"Досье Sample · HiTech"});
  const mobileRow=within(card).getByRole("button",{name:"Досье Sample · HiTech-Mobile"});
  expect(pcRow.textContent).toContain("Модератор");
  expect(pcRow.textContent).toContain("1 выгов.");
  expect(pcRow.textContent).toContain("2 устн. · 123 DC");
  expect(mobileRow.textContent).toContain("Хелпер");
  expect(mobileRow.textContent).toContain("0 выгов.");
  expect(mobileRow.textContent).toContain("1 устн. · 456 DC");
  expect(screen.getByText("Людей: 2 · позиций: 3")).toBeTruthy();
  expect(screen.getByText("Позиций: 3")).toBeTruthy();
  fireEvent.click(mobileRow);
  expect(screen.getByText("ЛИЧНОЕ ДЕЛО / HiTech-Mobile")).toBeTruthy();
  expect(screen.getByText("456 DC")).toBeTruthy();
  expect(screen.getByText(/Mobile history/)).toBeTruthy();
  expect(screen.queryByText(/PC history/)).toBeNull();
  const navigation=screen.getByRole("navigation",{name:"Досье по серверам"});
  expect(within(navigation).getByRole("button",{name:"Досье · HiTech-Mobile"}).getAttribute("aria-current")).toBe("page");
  fireEvent.click(within(navigation).getByRole("button",{name:"Досье · HiTech"}));
  expect(screen.getByText("123 DC")).toBeTruthy();
  expect(screen.getByText(/PC history/)).toBeTruthy();
  expect(screen.queryByText(/Mobile history/)).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Выдать выговор"}));
  fireEvent.change(screen.getByLabelText("Причина / комментарий"),{target:{value:"local fixture"}});
  vi.mocked(api.mutate).mockResolvedValue(fixture);
  fireEvent.click(screen.getByRole("button",{name:"Сохранить"}));
  await waitFor(()=>expect(api.mutate).toHaveBeenCalledWith(1,"action",{member_id:pc.id,kind:"warn",amount:1,reason:"local fixture"}));
 });
 it("compresses identical summaries without implying combined values",async()=>{
  vi.mocked(api.load).mockResolvedValue({...fixture,members:[pc,{...pc,id:mobile.id,server:mobile.server,nick:mobile.nick}]});
  render(<StaffPage/>);
  const card=await screen.findByRole("article",{name:"Сотрудник Sample"});
  expect(within(card).getByText("На каждом сервере")).toBeTruthy();
  expect(within(card).getAllByText(/123 DC/)).toHaveLength(1);
  expect(within(card).getByRole("button",{name:"Досье Sample · HiTech"})).toBeTruthy();
  fireEvent.click(within(card).getByRole("button",{name:"Досье Sample · HiTech-Mobile"}));
  expect(screen.getByText("ЛИЧНОЕ ДЕЛО / HiTech-Mobile")).toBeTruthy();
 });
 it("filters server and role before grouping, keeps single-server one-click",async()=>{
  render(<StaffPage/>);await screen.findByRole("article",{name:"Сотрудник Sample"});
  fireEvent.click(screen.getByRole("button",{name:/Фильтры/}));
  fireEvent.change(screen.getByLabelText("Сервер"),{target:{value:"HiTech-Mobile"}});
  expect(screen.getByText("Людей: 1 · позиций: 1")).toBeTruthy();
  expect(screen.queryByText("HiTech · Модератор")).toBeNull();
  expect(screen.queryByText("123 DC",{exact:false})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Открыть досье .*HiTech-Mobile/}));
  expect(screen.getByText("ЛИЧНОЕ ДЕЛО / HiTech-Mobile")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/К составу/}));
  fireEvent.change(screen.getByLabelText("Сервер"),{target:{value:""}});
  fireEvent.change(screen.getByLabelText("Должность"),{target:{value:"Хелпер"}});
  expect(screen.getByText("Людей: 1 · позиций: 1")).toBeTruthy();
  expect(screen.queryByText("123 DC",{exact:false})).toBeNull();
 });
 it("counts event people separately from server positions in actual Stats",async()=>{
  render(<StaffPage/>);
  await screen.findByRole("article",{name:"Сотрудник Sample"});
  fireEvent.click(screen.getByRole("button",{name:"Статистика"}));
  const summary=screen.getByText("Людей с событиями").closest(".st-kpi")!;
  expect(within(summary as HTMLElement).getByText("1")).toBeTruthy();
  expect(within(summary as HTMLElement).getByText("Позиций: 2 · сопоставленные")).toBeTruthy();
  const panel=screen.getByRole("region",{name:"По сотрудникам"});
  expect(within(panel).getAllByText("Sample")).toHaveLength(1);
  expect(within(panel).getByText("HiTech · HiTech-Mobile")).toBeTruthy();
  expect(within(panel).getByText("2")).toBeTruthy();
  expect(within(panel).queryByText("sAMPLE")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Фильтры/}));
  fireEvent.change(screen.getByLabelText("Сервер"),{target:{value:"HiTech-Mobile"}});
  expect(within(summary as HTMLElement).getByText("Позиций: 1 · сопоставленные")).toBeTruthy();
  expect(within(panel).getByText("HiTech-Mobile")).toBeTruthy();
  expect(within(panel).queryByText("HiTech · HiTech-Mobile")).toBeNull();
 });
 it("does not merge conflicting links, including hidden-account separation signals",async()=>{
  vi.mocked(api.load).mockResolvedValue({...fixture,members:[{...pc,email:"a@example.invalid"},{...mobile,email:"b@example.invalid"}]});
  render(<StaffPage/>);
  expect(await screen.findAllByText(/Конфликт привязки/)).toHaveLength(2);
  expect(screen.getAllByRole("article")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button",{name:"Открыть досье Sample · HiTech"}));
  expect(screen.queryByRole("navigation",{name:"Досье по серверам"})).toBeNull();
  expect(groupRosterMembers([{...pc,roster_group:"profile:"+pc.id},{...mobile,roster_group:"profile:"+mobile.id}])).toHaveLength(2);
  expect(groupRosterMembers([{...pc,roster_group:undefined},{...mobile,roster_group:undefined}])).toHaveLength(1);
 });
 it("never adds a hidden server or its management actions for restricted records",async()=>{
  vi.mocked(api.load).mockResolvedValue({...fixture,root:false,managed_servers:["HiTech"],members:[pc],events:[fixture.events[0]],own:[],permissions:["tab:staff","staff:manage"],server_permissions:{"HiTech":["tab:staff","staff:manage"]}});
  render(<StaffPage/>);
  fireEvent.click(await screen.findByRole("button",{name:"Открыть досье Sample · HiTech"}));
  expect(screen.queryByRole("navigation",{name:"Досье по серверам"})).toBeNull();
  expect(screen.queryByText("456 DC")).toBeNull();
  expect(screen.queryByRole("button",{name:"Выдать выговор"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Привязка"})).toBeNull();
 });
 it("ignores an old online response after switching to another server",async()=>{
  let resolve!: (value:api.Online[])=>void;
  vi.mocked(api.online).mockImplementation(()=>new Promise(r=>resolve=r));
  render(<StaffPage/>);
  fireEvent.click(await screen.findByRole("button",{name:"Досье Sample · HiTech"}));
  fireEvent.click(screen.getByRole("button",{name:"Загрузить за период"}));
  fireEvent.click(screen.getByRole("button",{name:"Досье · HiTech-Mobile"}));
  resolve([{day:"2026-12-25",ms:36000000}]);
  await waitFor(()=>expect(screen.queryByText(/всего 10ч/)).toBeNull());
  expect(screen.getByText("456 DC")).toBeTruthy();
 });
});
