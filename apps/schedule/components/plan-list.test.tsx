import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions", () => ({ createSchedule: vi.fn(), renameSchedule: vi.fn(), deleteSchedule: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { PlanList } from "@/components/plan-list";
import type { PlanRow } from "@/components/plan-list";

const row = (over: Partial<PlanRow>): PlanRow => ({ id: "p1", name: "Week", timeZone: "UTC", days: 3, role: "owner", updatedAt: "2026-12-01T12:00:00Z", version: 1, ...over });

describe("PlanList", () => {
  it("shows both empty states", () => {
    const html = renderToStaticMarkup(<PlanList plans={[]} />);
    expect(html).toContain("You have no schedules yet");
    expect(html).toContain("Nothing has been shared with you yet");
  });

  it("links each schedule and gives owners Rename and Delete", () => {
    const html = renderToStaticMarkup(<PlanList plans={[row({})]} />);
    expect(html).toContain('href="/s/p1"');
    expect(html).toContain("3 days");
    expect(html).toContain('aria-label="Rename Week"');
    expect(html).toContain('aria-label="Delete Week"');
  });

  it("shows a viewer or editor the role and no Rename or Delete", () => {
    const html = renderToStaticMarkup(<PlanList plans={[row({ id: "p2", name: "Theirs", role: "viewer", days: 1 }), row({ id: "p3", name: "Other", role: "editor" })]} />);
    expect(html).toContain("Can view");
    expect(html).toContain("Can edit");
    expect(html).toContain("1 day ·");
    expect(html).not.toContain("Rename");
    expect(html).not.toContain("Delete");
    expect(html).toContain("You have no schedules yet");
  });
});
