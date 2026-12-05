import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import type { VmTimeWork } from "@/lib/home/types";

import { VmTimeCard } from "./vm-time-card";

const TODAY = "2026-12-04";
const base: VmTimeWork = {
  today: TODAY,
  total: 2,
  weekHasDays: true,
  tasks: [{ id: "t1", title: "Reset the front table", dueDate: "2026-12-05", assignee: "Sam Lee" }],
  planograms: [{ planogramId: "p1", fixtureId: "f1", name: "Rack 1", dueDate: "2026-12-03" }],
};

describe("VmTimeCard", () => {
  it("is a region named VM time, with the count and a link to the schedule", () => {
    render(<VmTimeCard work={base} canTask />);
    expect(screen.getByRole("region", { name: "VM time" })).toBeInTheDocument();
    expect(screen.getByText("2 due with no VM time")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open the schedule" })).toHaveAttribute("href", "/schedule");
  });

  it("links a task to its sheet and a planogram to a new task for it when the viewer may add tasks", () => {
    render(<VmTimeCard work={base} canTask />);
    expect(screen.getByRole("link", { name: /Reset the front table/ })).toHaveAttribute("href", "/tasks?open=t1");
    expect(screen.getByRole("link", { name: /Rack 1/ })).toHaveAttribute("href", "/tasks/new?fixture=f1");
  });

  it("leaves the planogram row unlinked for a viewer who cannot add tasks", () => {
    render(<VmTimeCard work={base} canTask={false} />);
    expect(screen.getByText("Rack 1")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Rack 1/ })).toBeNull();
  });

  it("shows at most five rows", () => {
    const many = { ...base, total: 7, tasks: [] as VmTimeWork["tasks"], planograms: Array.from({ length: 7 }, (_, i) => ({ planogramId: `p${i}`, fixtureId: `f${i}`, name: `Table ${i}`, dueDate: TODAY })) };
    render(<VmTimeCard work={many} canTask />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("says nothing is scheduled this week when there is no schedule day and nothing is due", () => {
    render(<VmTimeCard work={{ ...base, total: 0, weekHasDays: false, tasks: [], planograms: [] }} canTask />);
    expect(screen.getByText("Nothing scheduled this week.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open the schedule" })).toBeVisible();
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("has no buttons: Home stays read-only", () => {
    render(<VmTimeCard work={base} canTask />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
