import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { linked, task, TODAY } from "@/components/tasks/test-task";

import { OpenTaskLines } from "./open-task-lines";

const rows = (n: number) => Array.from({ length: n }, (_, i) => linked({ id: `00000000-0000-4000-8000-00000000000${i}`, title: `Job ${i}`, assigneeId: "u", assigneeName: "Sam Lee", dueDate: "2026-12-05" }));

describe("OpenTaskLines", () => {
  it("says nothing when there are no open tasks", () => {
    const { container } = render(<OpenTaskLines tasks={[]} fixtureId="f1" today={TODAY} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows one line each, linking to the task, with the person and the due date", () => {
    render(<OpenTaskLines tasks={rows(2)} fixtureId="f1" today={TODAY} />);
    const link = screen.getByRole("link", { name: "Task: Job 0 · Sam Lee · Due Dec 5" });
    expect(link).toHaveAttribute("href", "/tasks?open=00000000-0000-4000-8000-000000000000");
    expect(link.className).toContain("min-h-11");
    expect(screen.queryByText(/more/)).not.toBeInTheDocument();
  });

  it("shows three and then + N more, to the Everyone list for this planogram", () => {
    render(<OpenTaskLines tasks={rows(5)} fixtureId="f1" today={TODAY} />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(screen.getByRole("link", { name: "+ 2 more" })).toHaveAttribute("href", "/tasks?view=everyone&for=f1");
  });

  it("reads Unassigned and Overdue in words", () => {
    render(<OpenTaskLines tasks={[task({ title: "Late one", dueDate: "2026-12-01" })]} fixtureId="f1" today={TODAY} />);
    expect(screen.getByRole("link", { name: "Task: Late one · Unassigned · Overdue · Dec 1" })).toBeInTheDocument();
  });
});
