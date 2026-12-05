import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { linked, task, TODAY } from "./test-task";
import { TaskRow } from "./task-row";

const row = (t: ReturnType<typeof task>, onOpen = vi.fn()) => render(<ul><TaskRow task={t} today={TODAY} onOpen={onOpen} /></ul>);

describe("TaskRow", () => {
  it("says each status in words", () => {
    const cases: [Partial<ReturnType<typeof task>>, string][] = [
      [{}, "Not started"],
      [{ state: "in_progress", startedAt: new Date() }, "In progress"],
      [{ state: "complete", completedAt: new Date(), completedByName: "Sam" }, "Complete"],
      [{ dueDate: "2026-12-02" }, "Overdue"],
    ];
    for (const [over, word] of cases) {
      const { unmount } = row(task(over));
      expect(screen.getByText(word)).toBeInTheDocument();
      unmount();
    }
  });

  it("shows For, the person and the due date, leaving out what is missing", () => {
    row(linked({ assigneeId: "u1", assigneeName: "Sam Lee", dueDate: "2026-12-05" }));
    expect(screen.getByText("For Table 1 · Sam Lee · Due Dec 5")).toBeInTheDocument();
  });

  it("reads Unassigned with no one, and for someone who left the store", () => {
    const { unmount } = row(task());
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    unmount();
    row(task({ assigneeId: "u1", assigneeName: "Sam Lee", leftStore: true }));
    expect(screen.getByText("Unassigned")).toBeInTheDocument();
    expect(screen.queryByText(/Sam Lee/)).not.toBeInTheDocument();
  });

  it("is due, not overdue, on the due day", () => {
    row(task({ dueDate: TODAY }));
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getByText("Unassigned · Due Dec 3")).toBeInTheDocument();
  });

  it("shows Started under the chip of an overdue task that was started", () => {
    row(task({ dueDate: "2026-12-01", state: "in_progress", startedAt: new Date("2026-12-02T12:00:00Z") }));
    expect(screen.getByText("Overdue")).toBeInTheDocument();
    expect(screen.getByText(/^Started/)).toBeInTheDocument();
  });

  it("does not repeat Overdue in the meta line, and keeps each part and its dot together", () => {
    row(linked({ assigneeId: "u1", assigneeName: "Sam Lee", dueDate: "2026-12-01" }));
    expect(screen.getAllByText(/Overdue/)).toHaveLength(1);
    const meta = screen.getByText(/^For Table 1/);
    expect(meta.textContent).toBe("For Table 1 · Sam Lee · Due Dec 1");
  });

  it("is a button at least 44 px tall that opens the task", async () => {
    const onOpen = vi.fn();
    row(task(), onOpen);
    const button = screen.getByRole("button", { name: /Reset the front table/ });
    expect(button.className).toContain("min-h-11");
    await userEvent.click(button);
    expect(onOpen).toHaveBeenCalledWith(task().id);
  });
});
