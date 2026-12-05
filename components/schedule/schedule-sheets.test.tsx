import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@liminal-bloom/ui/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => false }));
vi.mock("@/app/(app)/schedule/actions", () => ({ saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn() }));

import { day, TODAY, week } from "../../packages/scheduler/src/react/test-schedule";

describe("ScheduleWithSheets", () => {
  it("says Not scheduled yet by the panel's coverage, not by what is linked this week", async () => {
    const { ScheduleWithSheets } = await import("./schedule-sheets");
    const src = { canLink: true, tasks: [
      { id: "t-a", title: "Fold tables", assigneeName: null, dueDate: "2026-12-10", status: "not started", forText: null },
      { id: "t-b", title: "Reset wall", assigneeName: null, dueDate: "2026-12-30", status: "not started", forText: null },
    ] };
    const coverage = { tasks: [{ id: "t-a", title: "Fold tables", dueDate: "2026-12-10", assignee: "Unassigned" }], planograms: [] };
    render(<ScheduleWithSheets week={week()} today={TODAY} view="day" date={TODAY} canEdit taskSource={src} coverage={coverage} recent={[]} canManageTasks userId="u1" members={[]} />);
    await userEvent.click(screen.getByRole("button", { name: /Block 1/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Link a task" }));
    expect(screen.getByRole("group", { name: "Not scheduled yet" })).toHaveTextContent("Fold tables");
    expect(screen.getByRole("group", { name: "Not scheduled yet" })).not.toHaveTextContent("Reset wall");
  });

  it("counts a task this day already links (on or before its due day) as scheduled, before the page reloads", async () => {
    const { ScheduleWithSheets } = await import("./schedule-sheets");
    const src = { canLink: true, tasks: [
      { id: "t-a", title: "Fold tables", assigneeName: null, dueDate: "2026-12-30", status: "not started", forText: null },
      { id: "t-c", title: "Dress the window", assigneeName: null, dueDate: "2026-12-30", status: "not started", forText: null },
    ] };
    const coverage = { tasks: [
      { id: "t-a", title: "Fold tables", dueDate: "2026-12-30", assignee: "Unassigned" },
      { id: "t-c", title: "Dress the window", dueDate: "2026-12-30", assignee: "Unassigned" },
    ], planograms: [] };
    const d = day(TODAY, 2);
    const linked = { ...d, links: [{ blockId: d.blocks[1].id, taskId: "t-a" }] };
    render(<ScheduleWithSheets week={week([linked])} today={TODAY} view="day" date={TODAY} canEdit taskSource={src} coverage={coverage} recent={[]} canManageTasks userId="u1" members={[]} />);
    await userEvent.click(screen.getByRole("button", { name: /Block 1/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Link a task" }));
    expect(screen.getByRole("group", { name: "Not scheduled yet" })).toHaveTextContent("Dress the window");
    expect(screen.getByRole("group", { name: "Not scheduled yet" })).not.toHaveTextContent("Fold tables");
  });
});
