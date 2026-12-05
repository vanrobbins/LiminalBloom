import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { NotScheduledPanel } from "./not-scheduled-panel";

const tasks = Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}`, dueDate: "2026-12-12", assignee: "Unassigned" }));
const planograms = [{ planogramId: "p1", fixtureId: "f1", name: "Table 1", dueDate: "2026-12-11" }];

describe("NotScheduledPanel", () => {
  it("renders nothing without rows", () => {
    const { container } = render(<NotScheduledPanel coverage={{ tasks: [], planograms: [] }} today="2026-12-09" canManageTasks userId="u" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows five rows, then the rest in place, with task links", async () => {
    render(<NotScheduledPanel coverage={{ tasks, planograms: [] }} today="2026-12-09" canManageTasks userId="u" />);
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Task 0 · Due Dec 12 · Unassigned" })).toHaveAttribute("href", "/tasks?open=t0");
    await userEvent.click(screen.getByRole("button", { name: "+ 2 more" }));
    expect(screen.getAllByRole("link")).toHaveLength(7);
  });

  it("links a planogram row to a new task only for someone who manages tasks", () => {
    const { rerender } = render(<NotScheduledPanel coverage={{ tasks: [], planograms }} today="2026-12-09" canManageTasks userId="u" />);
    expect(screen.getByRole("link", { name: "Table 1 · Due Dec 11 · No task yet" })).toHaveAttribute("href", "/tasks/new?fixture=f1");
    rerender(<NotScheduledPanel coverage={{ tasks: [], planograms }} today="2026-12-09" canManageTasks={false} userId="u" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Table 1 · Due Dec 11 · No task yet")).toBeInTheDocument();
  });
});
