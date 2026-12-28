import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StaffTelegramLink } from "./StaffTelegramLink";

const secret = "CUBIX-TEST-SECRET-123";
const unlinked = {
  linked: false, notifications_enabled: false, linked_at: null,
  zone: "Europe/Berlin", quiet_start: "", quiet_end: "", bot_username: "TrustedStaffBot"
};
const linked = { ...unlinked, linked: true, notifications_enabled: true, linked_at: 1700000000 };
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {status, headers:{"Content-Type":"application/json"}});
let current: (typeof unlinked | typeof linked) & {available?:boolean} = unlinked;
let expires = 0;
const calls = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("/personnel/telegram/link/"));
const clicked = (action: string) => calls().filter(([url]) => String(url).endsWith("/" + action));

beforeEach(() => {
  current = unlinked;
  expires = Math.floor(Date.now()/1000) + 60;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    if (path.endsWith("/status")) return json(current);
    if (path.endsWith("/start")) {
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({notifications_enabled:true});
      return json({code:secret, expires_at:expires, bot_username: "TrustedStaffBot"});
    }
    if (path.endsWith("/revoke")) { current = unlinked; return json(current); }
    return json({}, 404);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const open = () => fireEvent.click(screen.getByRole("button", {name:/Telegram Личный аккаунт/}));

describe("Telegram private self-link", () => {
  it("collapsed panel makes no requests; opening only reads own status", async () => {
    render(<StaffTelegramLink/>);
    expect(calls()).toHaveLength(0);
    open();
    await screen.findByRole("button",{name:"Получить код подключения"});
    expect(clicked("status")).toHaveLength(1);
    expect(clicked("start")).toHaveLength(0);
    expect(clicked("revoke")).toHaveLength(0);
    expect(clicked("status")[0][1]?.credentials).toBe("include");
    expect(clicked("status")[0][1]?.cache).toBe("no-store");
  });
  it("disabled site integration clearly blocks new codes but still allows an existing self-link to be revoked",async()=>{
    current={...unlinked,available:false};
    render(<StaffTelegramLink/>);open();
    await screen.findByText("Telegram пока не подключён на сайте");
    const start=screen.getByRole("button",{name:"Получить код подключения"}) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    fireEvent.click(start);
    expect(clicked("start")).toHaveLength(0);
    cleanup();
    current={...linked,available:false};
    render(<StaffTelegramLink/>);open();
    await screen.findByText("Telegram пока не подключён на сайте");
    fireEvent.click(screen.getByRole("button",{name:"Отключить Telegram"}));
    fireEvent.click(screen.getByRole("button",{name:"Да, отключить"}));
    await screen.findByText("Привязка Telegram отключена.");
    expect(clicked("revoke")).toHaveLength(1);
  });
  it("creates a transient private command, validates official bot URI and removes code on close", async () => {
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Получить код подключения"}));
    await screen.findByText("/link "+secret);
    expect(screen.getByRole("link",{name:"личный чат рабочего бота"}).getAttribute("href")).toBe("https://t.me/TrustedStaffBot");
    expect(clicked("start")).toHaveLength(1);
    expect(JSON.stringify([...Object.keys(localStorage),...Object.values(localStorage),...Object.keys(sessionStorage),...Object.values(sessionStorage)])).not.toContain(secret);
    open();
    expect(screen.queryByText("/link "+secret)).toBeNull();
    open();
    await screen.findByRole("button",{name:"Получить код подключения"});
    expect(screen.queryByText("/link "+secret)).toBeNull();
    expect(clicked("start")).toHaveLength(1);
  });
  it("expires code without storing or reissuing it", async () => {
    expires = Math.floor(Date.now()/1000)+2;
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Получить код подключения"}));
    await screen.findByText("/link "+secret);
    await waitFor(()=>expect(screen.queryByText("/link "+secret)).toBeNull(),{timeout:3500});
    expect(screen.getByText("Срок действия кода истёк. Получите новый код.")).toBeTruthy();
    expect(clicked("start")).toHaveLength(1);
  });
  it("checks confirmation after command and clears the code",async()=>{
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Получить код подключения"}));
    await screen.findByText("/link "+secret);
    current=linked;
    fireEvent.click(screen.getByRole("button",{name:"Я отправил команду"}));
    await screen.findByText("Ваш Telegram подключён");
    expect(screen.queryByText("/link "+secret)).toBeNull();
    expect(screen.getByText("Служебные уведомления включены.")).toBeTruthy();
  });
  it("revoke requires explicit confirmation, cancel does nothing, then verifies refreshed status",async()=>{
    current=linked;
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Отключить Telegram"}));
    expect(clicked("revoke")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button",{name:"Отмена"}));
    expect(clicked("revoke")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button",{name:"Отключить Telegram"}));
    fireEvent.click(screen.getByRole("button",{name:"Да, отключить"}));
    await screen.findByText("Привязка Telegram отключена.");
    expect(clicked("revoke")).toHaveLength(1);
    expect(clicked("status")).toHaveLength(2);
    expect(screen.getByRole("button",{name:"Получить код подключения"})).toBeTruthy();
  });
  it("does not render a fabricated or malicious bot link, and backend error text is not exposed",async()=>{
    vi.mocked(fetch).mockImplementation(async (url)=>{
      if(String(url).endsWith("/status"))return json({...unlinked,bot_username:"https://evil.example"});
      return json({code:secret,expires_at:expires,bot_username:"https://evil.example"});
    });
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Получить код подключения"}));
    await screen.findByText("/link "+secret);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    vi.mocked(fetch).mockImplementation(async(url)=>{
      if(String(url).endsWith("/status"))return json(unlinked);
      return json({detail:secret},403);
    });
    render(<StaffTelegramLink/>);open();
    fireEvent.click(await screen.findByRole("button",{name:"Получить код подключения"}));
    await screen.findByRole("alert");
    expect(screen.queryByText(secret,{exact:false})).toBeNull();
  });
});
