import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AdmissionPolicyPanel } from "./AdmissionPolicyPanel";
import type { AdmissionPolicy, AdmissionPreview } from "./admissionPolicyModel";

vi.mock("../services/api/client", () => ({
  apiPath: (path: string) => "/api" + path,
  buildRequestHeaders: (headers: HeadersInit) => headers,
  readErrorMessage: async (response: Response) => (await response.json()).detail,
  AUTH_RECHECK_EVENT: "cubixrecipes:recheck-auth",
}));
const manual: AdmissionPolicy = {
  mode: "manual",
  google: { configured:true, valid:false, checked_at:null, expires_at:null, allowed_count:null, ignored_count:null, status:"unchecked" },
  manual: { whitelist_enabled:true, whitelist_count:7 },
};
const makePreview = (overrides: Partial<AdmissionPreview["google"]> = {}): AdmissionPreview => ({
  ...manual,
  google: { configured:true, valid:true, checked_at:Date.now()/1000, expires_at:(Date.now()+60000)/1000, allowed_count:12, ignored_count:3, status:"valid", ...overrides },
  preview_hash: "proof-hash",
});
const respond = (data: unknown, status=200) => ({ ok:status>=200 && status<300, status, json:async()=>data }) as Response;
const fetchMock = vi.fn();
const writes = () => fetchMock.mock.calls.filter(([,opt]) => opt.method==="PUT");
function mount(isOwner = true) {
  return render(<AdmissionPolicyPanel isOwner={isOwner} manualContent={<input aria-label="Whitelist email" defaultValue="allowed@example.invalid" />} />);
}
async function chooseGoogle() {
  await screen.findByText("Действующий источник допуска");
  fireEvent.click(screen.getByRole("radio", { name: /Доступ Google к таблице/ }));
}
beforeEach(() => {
  vi.clearAllMocks();vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (path: string, opt: RequestInit) => {
    if (path.endsWith("/preview")) return respond(makePreview());
    if (opt.method==="PUT") return respond({...manual,mode:"google_sheet",google:makePreview().google});
    return respond(manual);
  });
});
afterEach(() => { cleanup();vi.unstubAllGlobals(); });
describe("Owner admission source", () => {
  it("leaves existing manual whitelist visible and performs no write on open", async () => {
    mount();
    expect(await screen.findByLabelText("Whitelist email")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/admission-policy");
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
    expect(writes()).toHaveLength(0);
  });
  it("requires a fresh complete Google preview and explicit confirmation", async () => {
    mount();await chooseGoogle();
    const activate = screen.getByRole("button",{name:"Включить допуск Google"}) as HTMLButtonElement;
    expect(activate.disabled).toBe(true);
    expect(screen.queryByLabelText("Whitelist email")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Проверить список Google"}));
    await screen.findByText("Предпросмотр списка Google");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/admin/admission-policy/preview");
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(activate.disabled).toBe(true);
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox",{name:/Подтверждаю: доступ к данным/}));
    expect(activate.disabled).toBe(false);
    fireEvent.click(activate);
    await screen.findByText("Допуск Google сохранён.");
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(writes()[0][1].body)).toEqual({mode:"google_sheet",preview_hash:"proof-hash",confirm:true});
    expect(screen.queryByLabelText("Whitelist email")).toBeNull();
  });
  it.each([
    { valid:false, status:"error" as const, allowed_count:null },
    { expires_at:(Date.now()-10000)/1000 },
    { allowed_count:null },
  ])("blocks invalid or expired preview and never enables a write", async (google) => {
    fetchMock.mockImplementation(async (path:string) => respond(path.endsWith("/preview") ? makePreview(google) : manual));
    mount();await chooseGoogle();fireEvent.click(screen.getByRole("button",{name:"Проверить список Google"}));
    await screen.findByRole("alert");
    expect(screen.queryByRole("checkbox",{name:/Подтверждаю: доступ к данным/})).toBeNull();
    expect((screen.getByRole("button",{name:"Включить допуск Google"}) as HTMLButtonElement).disabled).toBe(true);
    expect(writes()).toHaveLength(0);
  });
  it("cannot check unconfigured Drive and keeps owner recovery explicit", async () => {
    fetchMock.mockResolvedValue(respond({...manual,google:{...manual.google,configured:false,status:"unconfigured"}}));
    mount();await chooseGoogle();
    expect((screen.getByRole("button",{name:"Проверить список Google"}) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Владелец сохраняет доступ/)).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });
  it("refreshes an already active Google ACL explicitly without a second mode write", async () => {
    const google = { ...manual, mode:"google_sheet" as const, google:makePreview().google };
    fetchMock.mockImplementation(async (path:string) => respond(path.endsWith("/preview")
      ? { ...google, google:{...google.google,allowed_count:15}, preview_hash:null } : google));
    mount();await screen.findByText("Действующий источник допуска");
    expect(screen.getByText(/Обновление действует сразу/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Обновить список Google"}));
    await screen.findByText(/Список Google обновлён/);
    expect(screen.getByText("15")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });

  it("returns to the existing manual list only after acknowledging the switch", async () => {
    const google = { ...manual, mode:"google_sheet" as const, google:makePreview().google };
    fetchMock.mockImplementation(async (_path:string,opt:RequestInit) => respond(opt.method==="PUT" ? manual : google));
    mount();await screen.findByText("Действующий источник допуска");
    fireEvent.click(screen.getByRole("radio",{name:/Ручной список/}));
    const activate = screen.getByRole("button",{name:"Включить ручной допуск"}) as HTMLButtonElement;
    expect(activate.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox",{name:/Подтверждаю возврат/}));
    fireEvent.click(activate);
    await screen.findByLabelText("Whitelist email");
    expect(writes()).toHaveLength(1);
    expect(JSON.parse(writes()[0][1].body)).toEqual({mode:"manual"});
  });
  it("never fetches settings or mounts private manual emails for nonowners", () => {
    mount(false);
    expect(screen.getByText(/доступно только владельцу/)).toBeTruthy();
    expect(screen.queryByLabelText("Whitelist email")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("redacts provider identities in a failed preview and never auto-writes", async () => {
    fetchMock.mockImplementation(async (path:string) => path.endsWith("/preview") ? respond({detail:"Permission for secret@example.invalid unavailable"},503) : respond(manual));
    mount();await chooseGoogle();fireEvent.click(screen.getByRole("button",{name:"Проверить список Google"}));
    await screen.findByRole("alert");
    expect(screen.queryByText(/secret@example.invalid/)).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("[почта скрыта]");
    expect(writes()).toHaveLength(0);
  });
});
