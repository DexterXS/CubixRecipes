import { describe, it, expect } from "vitest";
import { filterMembers, filterEvents, initialFilters } from "./model";
import { buildWorkspaceNavigation } from "../../app/workspaceNavigation";
import type { Member, Event } from "./api";
const p: Member = {
  id: "a",
  nick: "Sample",
  server: "HiTech",
  role: "Хелпер",
  source_role: "Хелпер",
  started: "2026-01-01",
  warnings: 0,
  oral: 0,
  plus: 0,
  minus: 0,
  balance: 10,
  active: true,
  promotion_date: null,
  review_removal: false,
};
const e: Event = {
  id: "a",
  member_id: "a",
  nick: "Sample",
  day: "2026-12-25",
  date_label: "2026-12-25",
  kind: "Устник",
  description: "Example",
  actor: "Admin",
  source: "site",
};
describe("personnel filters", () => {
  it("filters server, role, archive and nick", () => {
    expect(
      filterMembers(
        [p, { ...p, id: "b", active: false, server: "HiTech-Mobile" }],
        { ...initialFilters, q: "sample", role: "Хелпер", server: "HiTech" },
      ),
    ).toEqual([p]);
  });
  it("uses inclusive date ranges, author, type and member", () => {
    expect(
      filterEvents(
        [
          e,
          { ...e, id: "b", day: "2026-12-24" },
          { ...e, id: "c", member_id: "b" },
        ],
        {
          ...initialFilters,
          first: "2026-12-25",
          last: "2026-12-25",
          author: "admin",
          type: "Устник",
        },
        new Set(["a"]),
      ),
    ).toEqual([e]);
  });
  it("shows personnel entry for linked-account discovery without granting recipe administration", () => {
    expect(
      buildWorkspaceNavigation("ru", {
        canUseStaff: true,
        canCreateTemplates: false,
        canEditRecipes: false,
        canManageCloudFiles: false,
        canManageTasks: false,
        canUseTechnicalPanel: false,
      }).map((x) => x.id),
    ).toContain("staff");
  });
});
