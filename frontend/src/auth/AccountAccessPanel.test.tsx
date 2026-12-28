import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AuthUser } from "../types";
import { AccountAccessPanel } from "./AccountAccessPanel";
import { request } from "../services/api/client";
import { updateUserRole } from "../services/api/auth";
import type { AccessView, AccessPreview } from "./accountAccessModel";

vi.mock("../services/api/client", () => ({
  apiPath: (path: string) => "/api" + path,
  request: vi.fn(),
}));
vi.mock("../services/api/auth", () => ({ updateUserRole: vi.fn() }));

const users: AuthUser[] = [
  { id: 1, email: "owner@example.test", name: "Owner", role: "admin", is_root_admin: true },
  { id: 2, email: "alice@example.test", name: "Alice", role: "helper", is_root_admin: false, identity: { status: "verified", nickname: "AliceNick", server: "hitech" } },
  { id: 3, email: "pending@example.test", role: "default", is_root_admin: false, identity: { status: "pending", nickname: "PendingNick", server: "hitech-mobile" } },
];
const view: AccessView = {
  revision: 0, mode: "legacy",
  servers: { hitech: { role: "helper", overrides: {} }, "hitech-mobile": { role: "helper", overrides: {} } },
  global: { overrides: {} },
  server_labels: { hitech: "HiTech", "hitech-mobile": "HiTech Mobile" },
  permissions: [
    { key: "tab:editor", label: "Вкладка: Редактор", scope: "server", critical: false, tab: "editor" },
    { key: "recipes:edit", label: "Редактировать рецепты", scope: "server", critical: true, tab: "editor" },
    { key: "tab:nicks", label: "Вкладка: Ники", scope: "global", critical: true, tab: "nicks" },
  ],
  current: {
    hitech: { role: "helper", status: "legacy", permissions: ["tab:editor"] },
    "hitech-mobile": { role: "helper", status: "legacy", permissions: ["tab:editor"] },
  },
  audit: [],
};
const diff: AccessPreview = {
  before: view.current, after: { ...view.current, hitech: { ...view.current.hitech, role: "moderator", permissions: ["tab:editor","recipes:edit"], status: "manual" } },
  added: { hitech: ["recipes:edit"], "hitech-mobile": [] }, removed: { hitech: [], "hitech-mobile": ["tab:editor"] },
  preview_hash: "proof-hash",
};
const saved: AccessView = { ...view, mode: "manual", revision: 1 };
const refresh = vi.fn(async () => {});
function mount(isOwner = true) {
  return render(<AccountAccessPanel users={users} status="Users: 3" isOwner={isOwner} onRefresh={refresh} onSaved={refresh} renderIdentityReview={() => <button>Подтвердить ник</button>} />);
}
async function chooseAlice() {
  fireEvent.click(screen.getByRole("button", { name: /AliceNick/ }));
  await screen.findByText("Действующий режим");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(request).mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/preview")) return diff as any;
    if (init?.method === "PUT") return saved as any;
    return view as any;
  });
  vi.mocked(updateUserRole).mockResolvedValue({ ok: true, user: { ...users[1], role: "moderator" } });
});
afterEach(cleanup);

describe("Account access workspace", () => {
  it("searches accounts and reviews access without any write on open", async () => {
    mount();
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Поиск аккаунта"), { target: { value: "Alice" } });
    expect(screen.queryByRole("button", { name: /PendingNick/ })).toBeNull();
    await chooseAlice();
    expect(request).toHaveBeenCalledWith("/api/admin/account-access/2", { cache: "no-store" });
    expect(vi.mocked(request).mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(screen.queryByLabelText("Новый режим доступа")).toBeNull();
    expect(updateUserRole).not.toHaveBeenCalled();
  });

  it("requires a fresh preview and explicit save; manual server overrides are isolated", async () => {
    mount(); await chooseAlice();
    fireEvent.click(screen.getByRole("button", { name: "Редактировать доступ" }));
    fireEvent.change(screen.getByLabelText("Новый режим доступа"), { target: { value: "manual" } });
    fireEvent.change(screen.getByLabelText("Базовое звание на сервере"), { target: { value: "moderator" } });
    fireEvent.change(screen.getByLabelText("Поиск права"), { target: { value: "Редактировать рецепты" } });
    fireEvent.change(screen.getByLabelText("Редактировать рецепты"), { target: { value: "allow" } });
    expect(vi.mocked(request).mock.calls.filter(([,opt]) => opt?.method === "PUT")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Предпросмотр изменений" }));
    const first = await screen.findByRole("region", { name: "Предпросмотр доступа" });
    expect(within(first).getByText("+ Редактировать рецепты")).toBeTruthy();
    expect(within(first).getByText("− Вкладка: Редактор")).toBeTruthy();
    const previewCall = vi.mocked(request).mock.calls.find(([path]) => String(path).endsWith("/preview"));
    const proposed = JSON.parse(String(previewCall?.[1]?.body));
    expect(proposed.servers.hitech).toEqual({ role: "moderator", overrides: { "recipes:edit": "allow" } });
    expect(proposed.servers["hitech-mobile"]).toEqual({ role: "helper", overrides: {} });
    fireEvent.change(screen.getByLabelText("Редактировать рецепты"), { target: { value: "deny" } });
    expect(screen.queryByRole("button", { name: "Подтвердить и сохранить" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Общие права" }));
    fireEvent.change(screen.getByLabelText("Поиск права"), { target: { value: "Ники" } });
    fireEvent.change(screen.getByLabelText("Вкладка: Ники"), { target: { value: "allow" } });
    fireEvent.click(screen.getByRole("button", { name: "Предпросмотр изменений" }));
    fireEvent.click(await screen.findByRole("button", { name: "Подтвердить и сохранить" }));
    await waitFor(() => {
      const put = vi.mocked(request).mock.calls.find(([, opt]) => opt?.method === "PUT");
      expect(put?.[0]).toBe("/api/admin/account-access/2");
      const body = JSON.parse(String(put?.[1]?.body));
      expect(body).toMatchObject({ revision: 0, mode:"manual", preview_hash:"proof-hash", confirm:true, global:{overrides:{"tab:nicks":"allow"}} });
      expect(body.servers.hitech.overrides["recipes:edit"]).toBe("deny");
    });
    expect(updateUserRole).not.toHaveBeenCalled();
  });

  it("warns before saving a preview that would close whitelist access", async () => {
    vi.mocked(request).mockImplementation(async (path: string) => path.endsWith("/preview")
      ? { ...diff, whitelist_before:true, whitelist_after:false } as any
      : { ...view, whitelist_allowed:true } as any);
    mount(); await chooseAlice();
    fireEvent.click(screen.getByRole("button", { name: "Редактировать доступ" }));
    fireEvent.change(screen.getByLabelText("Новый режим доступа"), { target: { value: "manual" } });
    fireEvent.click(screen.getByRole("button", { name: "Предпросмотр изменений" }));
    const save = await screen.findByRole("button", { name: "Подтвердить и сохранить" }) as HTMLButtonElement;
    expect(screen.getByText(/После сохранения аккаунт не сможет войти на сайт/)).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Я понимаю, что вход аккаунта будет закрыт"));
    expect(save.disabled).toBe(false);
    expect(vi.mocked(request).mock.calls.filter(([,opt]) => opt?.method === "PUT")).toHaveLength(0);
  });

  it("keeps legacy rank changes explicit and leaves opening/selection read-only", async () => {
    mount(); await chooseAlice();
    fireEvent.click(screen.getByRole("button", { name: "Редактировать доступ" }));
    fireEvent.change(screen.getByLabelText("Старое звание"), { target: { value: "moderator" } });
    expect(updateUserRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Проверить смену старого звания" }));
    expect(updateUserRole).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить старое звание" }));
    await waitFor(() => expect(updateUserRole).toHaveBeenCalledWith(2, "moderator"));
  });

  it("does not allow changing the owner or a pending account; identity check stays available", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Owner/ }));
    expect(screen.getByText(/Аккаунт владельца сайта не ограничивается/)).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /PendingNick/ }));
    await screen.findByText("Сначала подтвердите игровой ник.");
    expect(screen.getByRole("button", { name: "Подтвердить ник" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Редактировать доступ" })).toBeNull();
  });

  it("does not request protected account details or show editor to a non-owner", () => {
    mount(false);
    fireEvent.click(screen.getByRole("button", { name: /AliceNick/ }));
    expect(screen.getByText("Изменение индивидуального доступа доступно только владельцу сайта.")).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    expect(updateUserRole).not.toHaveBeenCalled();
  });
});
