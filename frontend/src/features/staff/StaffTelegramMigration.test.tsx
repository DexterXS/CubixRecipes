import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import StaffTelegramMigration from "./StaffTelegramMigration";
import {StaffPage} from "./StaffPage";
import StaffIntegrationTools from "./StaffIntegrationTools";
import * as staff from "./api";
import type {Data} from "./api";

vi.mock("./api",async load=>{const actual=await load<typeof import("./api")>();return {...actual,load:vi.fn()};});
const secretId=998877665544;
const batch={batch_key:"fixture-batch-123",candidates:3,created_at:Math.floor(Date.now()/1000)-10,expires_at:Math.floor(Date.now()/1000)+3600};
const ready=(index:number,nick:string,purchases=0)=>({
  index,status:"ready",nick,server:"HiTech",account_email:`${nick.toLowerCase()}@example.test`,
  telegram_id:secretId+index,approved_by:secretId+10,user_id:1234,member_id:"member-"+index,
  approval_ref:"legacy-approved:"+index,
  history_counts:{attendance:5,payroll:2,bonuses:0,observations:0,exempt_ranges:0,discipline:0,pending_requests:1+purchases},
  pending_requests:[{kind:"problem",legacy_report_id:8,created:"2026-12-01",importable:true},
    ...Array.from({length:purchases},(_,i)=>({kind:"purchase",legacy_report_id:20+i,created:"2026-12-01",importable:false}))],
  blocked_purchase_requests:purchases,
});
const initialRows=[ready(0,"Alice",2),{index:1,status:"blocked",telegram_id:secretId+1,reason:"Конфликт или нет действующей привязки аккаунта"},ready(2,"Bob")];
let enabled=true;let conflictOnSubset=false;
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const mockCalls=()=>vi.mocked(fetch).mock.calls.filter(([url])=>String(url).includes("/migration/staged"));
const apiCalls=(action:string)=>mockCalls().filter(([url])=>String(url).endsWith(action));
const load=()=>fireEvent.click(screen.getByRole("button",{name:"Загрузить пакеты"}));
const fullPreview=async()=>fireEvent.click(await screen.findByRole("button",{name:"Предпросмотр пакета"}));
const checkAlice=async()=>fireEvent.click(await screen.findByRole("checkbox",{name:"Выбрать Alice (HiTech)"}));
const review=()=>fireEvent.click(screen.getByRole("button",{name:"Перепроверить выбранные"}));

const staffData:Data={revision:1,root:true,managed_servers:[],own:[],members:[],events:[],requests:[],items:[],settings:{mode:"sheet_to_site",write:Object.fromEntries(staff.writeFields.map(f=>[f,false])) as NonNullable<Data["settings"]>["write"]},sync:null,source_ready:true};
beforeEach(()=>{
  enabled=true;conflictOnSubset=false;
  vi.mocked(staff.load).mockResolvedValue(staffData);
  vi.stubGlobal("fetch",vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
    const p=String(url);
    if(p.endsWith("/migration/staged"))return json({batches:[batch],migration_enabled:enabled});
    if(p.endsWith("/preview")){
      const body=JSON.parse(String(init?.body));
      const ids:number[]=body.include_indices??[0,1,2];
      const rows=ids.map(i=>conflictOnSubset&&body.include_indices&&i===0?{index:0,status:"blocked",reason:"У одного из аккаунтов другая Telegram-привязка"}:initialRows[i]);
      const n=rows.filter(r=>r.status==="ready").length;
      return json({batch_key:batch.batch_key,include_indices:ids,revision:1,rows,ready:n,blocked:rows.length-n,preview_hash:"hash-"+ids.join("-")});
    }
    if(p.endsWith("/apply")){
      const body=JSON.parse(String(init?.body));
      return json({batch_key:body.batch_key,include_indices:body.include_indices,linked:body.include_indices.length,existing:0,ledger_records:7,imported_requests:1,blocked_purchase_requests:2});
    }
    return json({},404);
  }));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe("Owner-reviewed staged Telegram migration",()=>{
  it("removes legacy migration from routine settings and retains the collapsed root tools",async()=>{
    render(<StaffPage/>);
    fireEvent.click(await screen.findByRole("button",{name:"Настройки"}));
    expect(screen.queryByRole("heading",{name:"Старые привязки Telegram"})).toBeNull();
    cleanup();render(<StaffIntegrationTools isRoot/>);
    fireEvent.click(screen.getByRole("button",{name:/Старые привязки Telegram Исторические/}));
    expect(await screen.findByRole("heading",{name:"Старые привязки Telegram"})).toBeTruthy();
    expect(mockCalls()).toHaveLength(0);
    cleanup();
    vi.mocked(staff.load).mockResolvedValue({...staffData,root:false,own:["HiTech:alice"]});
    render(<StaffPage/>);
    await screen.findByRole("button",{name:"Состав"});
    expect(screen.queryByRole("button",{name:"Настройки"})).toBeNull();
    expect(screen.queryByRole("heading",{name:"Старые привязки Telegram"})).toBeNull();
  });
  it("never exposes Telegram IDs, excludes blocked candidates, and requires fresh subset preview and explicit owner confirmation",async()=>{
    render(<StaffTelegramMigration/>);load();await fullPreview();
    await screen.findByText("Строка 2 · Не готова");
    expect(screen.getByText("Конфликт или нет действующей привязки аккаунта")).toBeTruthy();
    expect(screen.queryByText(String(secretId),{exact:false})).toBeNull();
    expect(screen.queryByRole("checkbox",{name:/Строка 2/})).toBeNull();
    expect(screen.queryByRole("button",{name:/Перенести выбранные/})).toBeNull();
    await checkAlice();
    review();
    await screen.findByText("Выбранные записи повторно проверены: 1");
    const apply=screen.getByRole("button",{name:"Перенести выбранные (1)"}) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(apply);
    expect(apiCalls("/apply")).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox",{name:"Подтверждаю перенос только выбранных записей"}));
    fireEvent.click(apply);
    await screen.findByText("Перенос завершён");
    expect(apiCalls("/apply")).toHaveLength(1);
    expect(JSON.parse(String(apiCalls("/apply")[0][1]?.body))).toEqual({
      batch_key:batch.batch_key,include_indices:[0],preview_hash:"hash-0",confirm:true,
    });
    expect(screen.getByText(/Старых покупок не перенесено: 2/)).toBeTruthy();
    expect(mockCalls().every(c=>c[1]?.cache==="no-store"&&c[1]?.credentials==="include")).toBe(true);
  });
  it("only reveals a Telegram evidence ID after an explicit per-row action inside root review",async()=>{
    render(<StaffTelegramMigration/>);load();await fullPreview();
    await screen.findByText("Строка 2 · Не готова");
    expect(screen.queryByText(String(secretId),{exact:false})).toBeNull();
    fireEvent.click(screen.getAllByText("История и подтверждение")[0]);
    fireEvent.click(screen.getByRole("button",{name:"Показать служебные ID строки 1"}));
    expect(screen.getByText("Telegram ID: "+secretId)).toBeTruthy();
    expect(screen.getByText("Подтвердил Telegram ID: "+(secretId+10))).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Скрыть служебные ID строки 1"}));
    expect(screen.queryByText(String(secretId),{exact:false})).toBeNull();
    expect(apiCalls("/apply")).toHaveLength(0);
  });
  it("selection changes invalidate confirmation and hash; select all includes only ready rows",async()=>{
    render(<StaffTelegramMigration/>);load();await fullPreview();
    await checkAlice();review();await screen.findByText("Выбранные записи повторно проверены: 1");
    fireEvent.click(screen.getByRole("checkbox",{name:"Подтверждаю перенос только выбранных записей"}));
    fireEvent.click(screen.getByRole("button",{name:"Выбрать готовые"}));
    expect(screen.queryByRole("button",{name:"Перенести выбранные (1)"})).toBeNull();
    review();await screen.findByText("Выбранные записи повторно проверены: 2");
    expect(JSON.parse(String(apiCalls("/preview")[apiCalls("/preview").length-1]?.[1]?.body))).toEqual({batch_key:batch.batch_key,include_indices:[0,2]});
    expect((screen.getByRole("button",{name:"Перенести выбранные (2)"}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("checkbox",{name:"Подтверждаю перенос только выбранных записей"}) as HTMLInputElement).checked).toBe(false);
  });
  it("recheck conflict removes the row and requires a further recheck",async()=>{
    render(<StaffTelegramMigration/>);load();await fullPreview();await screen.findByText("Строка 2 · Не готова");
    fireEvent.click(screen.getByRole("button",{name:"Выбрать готовые"}));conflictOnSubset=true;
    review();await screen.findByText("Строка 1 · Не готова");
    expect(screen.queryByRole("checkbox",{name:"Выбрать Alice (HiTech)"})).toBeNull();
    expect(screen.queryByRole("button",{name:/Перенести выбранные/})).toBeNull();
    expect(apiCalls("/apply")).toHaveLength(0);
  });
  it("allows reviewing even when migration gate is disabled, but cannot apply",async()=>{
    enabled=false;render(<StaffTelegramMigration/>);load();await fullPreview();await checkAlice();
    review();await screen.findByText("Выбранные записи повторно проверены: 1");
    expect(screen.getByText("Разрешение миграции выключено")).toBeTruthy();
    expect((screen.getByRole("checkbox",{name:"Подтверждаю перенос только выбранных записей"}) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button",{name:"Перенести выбранные (1)"}) as HTMLButtonElement).disabled).toBe(true);
    expect(apiCalls("/apply")).toHaveLength(0);
  });
  it("malformed server preview fails closed, does not print raw identity or allow apply",async()=>{
    vi.mocked(fetch).mockImplementation(async(url)=>{
      if(String(url).endsWith("/migration/staged"))return json({batches:[batch],migration_enabled:true});
      return json({batch_key:batch.batch_key,include_indices:[1],rows:initialRows,ready:3,blocked:0,preview_hash:"private-value"});
    });
    render(<StaffTelegramMigration/>);load();await fullPreview();
    await screen.findByRole("alert");
    expect(screen.queryByText("private-value")).toBeNull();
    expect(screen.queryByRole("button",{name:/Перенести выбранные/})).toBeNull();
    expect(apiCalls("/apply")).toHaveLength(0);
  });
});
