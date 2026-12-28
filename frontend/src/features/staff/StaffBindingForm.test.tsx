// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StaffPage } from "./StaffPage";
import * as api from "./api";
import type { Data, Member } from "./api";
vi.mock("./api", async (load) => ({...await load<typeof import("./api")>(),load:vi.fn(),mutate:vi.fn(),bindingAccounts:vi.fn()}));
const p = (id:string,nick:string,server:string,email=""):Member=>({
  id,nick,server,email,role:"Хелпер",source_role:"Хелпер",started:"",warnings:0,oral:0,plus:0,minus:0,balance:0,active:true,promotion_date:null,review_removal:false
});
const members=[p("HiTech:one","One","HiTech","old@example.test"),p("HiTech:two","Other","HiTech","busy@example.test"),p("HiTech-Mobile:three","Third","HiTech-Mobile","cross@example.test")];
const fixture:Data={revision:1,root:true,managed_servers:[],own:[],members,events:[],requests:[],items:[],settings:null,sync:null};
const accounts:api.BindingAccount[]=[
  {email:"new@example.test",name:"New Person",nickname:"SuperNick",server:"hitech"},
  {email:"busy@example.test",name:"Busy",nickname:"Other",server:"hitech"},
  {email:"cross@example.test",name:"Cross Server",nickname:"Third",server:"hitech-mobile"},
];
beforeEach(()=>{vi.clearAllMocks();vi.mocked(api.load).mockResolvedValue(fixture);vi.mocked(api.bindingAccounts).mockResolvedValue({accounts});vi.mocked(api.mutate).mockResolvedValue(fixture);});
afterEach(cleanup);
async function open() {
  render(<StaffPage/>);
  fireEvent.click(await screen.findByText("One",{exact:true}));
  fireEvent.click(await screen.findByRole("button",{name:"Привязка"}));
}
const emailInput = () => screen.getByLabelText(/Google-почта сотрудника/) as HTMLInputElement;
const saveButton = () => screen.getByRole("button",{name:"Сохранить"}) as HTMLButtonElement;
describe("Staff binding accounts",()=>{
  it("loads only on opening, searches nickname/email, and selects without writing until save",async()=>{
    render(<StaffPage/>);fireEvent.click(await screen.findByText("One",{exact:true}));expect(api.bindingAccounts).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button",{name:"Привязка"}));
    await screen.findByText("SuperNick");expect(emailInput().value).toBe("old@example.test");
    fireEvent.change(screen.getByLabelText("Поиск аккаунта"),{target:{value:"nothing"}});
    expect(screen.getByText(/Совпадений нет/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Поиск аккаунта"),{target:{value:"supernick"}});
    fireEvent.click(screen.getByRole("button",{name:/SuperNick/}));
    expect(emailInput().value).toBe("new@example.test");expect(api.mutate).not.toHaveBeenCalled();
    fireEvent.click(saveButton());await waitFor(()=>expect(api.mutate).toHaveBeenCalledWith(1,"bind",{member_id:members[0].id,email:"new@example.test",manager:false}));
  });
  it("blocks same-server duplicates including manual input while permitting another server",async()=>{
    await open();await screen.findByText("SuperNick");
    expect((screen.getByRole("button",{name:/Busy/}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(emailInput(),{target:{value:"BUSY@example.test"}});
    expect(saveButton().disabled).toBe(true);expect(screen.getByRole("alert").textContent).toContain("Other");
    fireEvent.click(screen.getByRole("button",{name:/Cross Server/}));
    expect(saveButton().disabled).toBe(false);expect(emailInput().value).toBe("cross@example.test");
  });
  it("requires explicit unlink and doesn't write before saving",async()=>{
    await open();await screen.findByText("SuperNick");fireEvent.change(emailInput(),{target:{value:""}});
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"Отвязать аккаунт"}));
    expect(saveButton().disabled).toBe(false);expect(api.mutate).not.toHaveBeenCalled();
    fireEvent.click(saveButton());await waitFor(()=>expect(api.mutate).toHaveBeenCalledWith(1,"bind",{member_id:members[0].id,email:"",manager:false}));
  });
  it("keeps manual entry when the account load fails and retries",async()=>{
    vi.mocked(api.bindingAccounts).mockRejectedValueOnce(new Error("test"));
    await open();await screen.findByText(/Не удалось загрузить список аккаунтов/);
    fireEvent.change(emailInput(),{target:{value:"manual@example.test"}});expect(saveButton().disabled).toBe(false);
    fireEvent.click(screen.getByRole("button",{name:"Повторить"}));await screen.findByText("SuperNick");
    expect(emailInput().value).toBe("manual@example.test");
  });
  it("does not fetch or expose account picker for an ordinary employee",async()=>{
    vi.mocked(api.load).mockResolvedValue({...fixture,root:false,own:[members[0].id],members:[members[0]]});
    render(<StaffPage/>);await screen.findByText("ЛИЧНОЕ ДЕЛО / HiTech");
    expect(screen.queryByRole("button",{name:"Привязка"})).toBeNull();expect(api.bindingAccounts).not.toHaveBeenCalled();
  });
});
