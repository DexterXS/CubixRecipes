import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StaffDirectSourcePreview } from "./StaffDirectSourcePreview";
import { StaffSettings } from "./StaffSettings";
import StaffIntegrationTools from "./StaffIntegrationTools";
import type { Data, Settings } from "./api";
import { writeFields } from "./api";

const valid = {configured:true,direct_enabled:false,valid:true,member_count:27,log_count:184,servers:{"HiTech":10,"HiTech-Mobile":17}};
const json = (value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}});
const mockFetch = () => vi.mocked(fetch);
const verify = () => fireEvent.click(screen.getByRole("button",{name:"Проверить прямое чтение таблицы"}));

beforeEach(()=>vi.stubGlobal("fetch",vi.fn(async()=>json(valid))));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe("Staff direct read-only preview",()=>{
  it("does not fetch until explicitly clicked and shows only aggregates without enabling the direct mode",async()=>{
    render(<StaffDirectSourcePreview/>);
    expect(mockFetch()).not.toHaveBeenCalled();
    verify();
    await screen.findByText("Прямое чтение проверено");
    expect(mockFetch()).toHaveBeenCalledTimes(1);
    expect(mockFetch()).toHaveBeenCalledWith(expect.stringMatching(/\/api\/personnel\/telegram\/source\/preview$/),
      expect.objectContaining({method:"POST",body:"{}",credentials:"include",cache:"no-store"}));
    expect(screen.getByText("Прямой режим выключен")).toBeTruthy();
    expect(screen.getByText("27")).toBeTruthy();
    expect(screen.getByText("184")).toBeTruthy();
    expect(screen.getByText("HiTech Mobile")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
  it("shows configuration missing and does not misreport zero rows as validated",async()=>{
    mockFetch().mockResolvedValue(json({configured:false,direct_enabled:false,valid:false,member_count:0,log_count:0,servers:{},message:"SECRET_READER"}));
    render(<StaffDirectSourcePreview/>);verify();
    await screen.findByText("Доступ к прямому чтению не настроен");
    expect(screen.queryByText("Прямое чтение проверено")).toBeNull();
    expect(screen.queryByText("SECRET_READER")).toBeNull();
    expect(screen.queryByText("Сотрудники")).toBeNull();
  });
  it("retains actual enabled status even when validation fails",async()=>{
    mockFetch().mockResolvedValue(json({...valid,direct_enabled:true,valid:false}));
    render(<StaffDirectSourcePreview/>);verify();
    await screen.findByText("Источник не прошёл проверку");
    expect(screen.getByText("Прямой режим включён")).toBeTruthy();
    expect(screen.queryByText("184")).toBeNull();
  });
  it("denies unexpected response shapes and never prints personal backend data",async()=>{
    mockFetch().mockResolvedValue(json({...valid,member_count:"SECRET_PROFILE"}));
    render(<StaffDirectSourcePreview/>);verify();
    await screen.findByRole("alert");
    expect(screen.queryByText("SECRET_PROFILE")).toBeNull();
  });
  it("leaves routine StaffSettings clean and mounts only on explicit owner technical action",()=>{
    const draft:Settings={mode:"sheet_to_site",write:Object.fromEntries(writeFields.map(f=>[f,false])) as Settings["write"]};
    const data:Data={revision:1,root:false,managed_servers:[],own:[],members:[],events:[],requests:[],items:[],settings:draft,sync:null,source_ready:true};
    const props={draft,setDraft:vi.fn(),busy:false,change:vi.fn(),diff:null,setDiff:vi.fn(),confirm:false,setConfirm:vi.fn(),syncApply:vi.fn()};
    const view=render(<StaffSettings data={data} {...props}/>);
    expect(screen.queryByRole("button",{name:"Проверить прямое чтение таблицы"})).toBeNull();
    view.rerender(<StaffSettings data={{...data,root:true}} {...props}/>);
    expect(screen.queryByRole("button",{name:"Проверить прямое чтение таблицы"})).toBeNull();
    cleanup();render(<StaffIntegrationTools isRoot/>);
    expect(screen.queryByRole("button",{name:"Проверить прямое чтение таблицы"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:/Прямое чтение таблицы Проверка/}));
    expect(screen.getByRole("button",{name:"Проверить прямое чтение таблицы"})).toBeTruthy();
    expect(mockFetch()).not.toHaveBeenCalled();
  });
});
