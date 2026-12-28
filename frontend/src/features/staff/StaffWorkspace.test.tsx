// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StaffPage } from "./StaffPage";
import * as api from "./api";
import type { Data, Event } from "./api";

vi.mock("./api", async (load) => {
  const actual = await load<typeof import("./api")>();
  return { ...actual, load: vi.fn() };
});

const events: Event[] = Array.from({ length: 1195 }, (_, i) => ({
  id: `event-${i}`, kind: i < 1193 ? "Dark Coin" : "Устник", nick: i < 1193 ? "ExampleLongStaffNickname" : "Other",
  member_id: i < 1193 ? "HiTech:Example" : "HiTech-Mobile:Other", day: "2026-12-27", date_label: "2026-12-27",
  description: "Test", actor: i < 1193 ? "Admin" : "Manager", source: i < 1193 ? "sheet" : "site",
}));
const fixture: Data = {
  revision: 1, root: true, managed_servers: [], own: [], members: [], events, requests: [], items: [],
  settings: { mode: "sheet_to_site", write: Object.fromEntries(api.writeFields.map((f) => [f, false])) as api.Settings["write"] },
  sync: null, source_ready: true, writer_ready: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.load).mockResolvedValue(fixture);
});
afterEach(cleanup);

describe("Compact staff workspace", () => {
  it("navigates through the shared icon tabs and renders complete counts and proportion tracks", async () => {
    render(<StaffPage />);
    const navigation = await screen.findByRole("navigation", { name: "Персонал" });
    const buttons = within(navigation).getAllByRole("button");
    expect(buttons.map(b => b.textContent)).toEqual(["Состав", "Журнал", "Статистика", "Заявки", "Предметы", "Настройки"]);
    expect(buttons.every(b => b.querySelector("svg[aria-hidden=true]"))).toBe(true);
    expect(screen.queryByRole("combobox", { name: "Раздел персонала" })).toBeNull();
    const roster = within(navigation).getByRole("button", { name: "Состав" });
    const stats = within(navigation).getByRole("button", { name: "Статистика" });
    expect(roster.getAttribute("aria-current")).toBe("page");
    fireEvent.click(stats);
    expect(stats.getAttribute("aria-current")).toBe("page");
    expect(roster.hasAttribute("aria-current")).toBe(false);
    const types = screen.getByRole("region", { name: "По типам событий" });
    const coin = within(types).getByText("Dark Coin").closest(".st-stat")!;
    expect(within(coin as HTMLElement).getByText("1193")).toBeTruthy();
    expect((coin.querySelector(".st-stat-track i") as HTMLElement).style.width).toBe(`${1193 / 1195 * 100}%`);
    expect(within(types).getByText("2")).toBeTruthy();
    const people = screen.getByRole("region", { name: "По сотрудникам" });
    expect(within(people).getByText("ExampleLongStaffNickname")).toBeTruthy();
    expect(within(people).getByText("1193")).toBeTruthy();
  });

  it("keeps all filters functional when collapsed and restores their current values", async () => {
    render(<StaffPage />);
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Персонал" })).getByRole("button", { name: "Статистика" }));
    const toggle = screen.getByRole("button", { name: /Фильтры/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(screen.getByLabelText("Источник"), { target: { value: "site" } });
    expect(screen.getByRole("region", { name: "По типам событий" }).textContent).not.toContain("Dark Coin");
    expect(toggle.textContent).toContain("1");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect((screen.getByLabelText("Источник") as HTMLSelectElement).value).toBe("site");
    fireEvent.change(screen.getByLabelText("Поиск"), { target: { value: "no-result" } });
    expect(screen.getByText("Нет событий за выбранный период")).toBeTruthy();
  });

  it("does not grant the shared tabs a root-only settings option", async () => {
    vi.mocked(api.load).mockResolvedValue({ ...fixture, root: false, settings: null, managed_servers: ["HiTech"] });
    render(<StaffPage />);
    const navigation = await screen.findByRole("navigation", { name: "Персонал" });
    expect(within(navigation).getAllByRole("button")).toHaveLength(5);
    expect(within(navigation).queryByRole("button", { name: "Настройки" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Актуализировать" })).toBeNull();
  });
});
