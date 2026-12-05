import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));

import { linked, task } from "@/components/tasks/test-task";

import { TeamTasksCard } from "./team-tasks-card";
import { YourTasksCard } from "./your-tasks-card";

const TODAY = "2026-12-03";
const row = (n: number, over = {}) => task({ id: `00000000-0000-4000-8000-00000000000${n}`, title: `Job ${n}`, ...over });

describe("YourTasksCard", () => {
  it("is titled Your tasks and gives each task as a link to its sheet, with no buttons", () => {
    render(<YourTasksCard work={{ rows: [linked({ id: "00000000-0000-4000-8000-000000000001", title: "Set Table 1", assigneeId: "u", assigneeName: "Sam Lee", dueDate: "2026-12-05" })], total: 1, today: TODAY }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Your tasks" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Set Table 1/ });
    expect(link).toHaveAttribute("href", "/tasks?open=00000000-0000-4000-8000-000000000001");
    expect(link).toHaveTextContent("For Table 1 · Sam Lee · Due Dec 5");
    expect(link).toHaveTextContent("Not started");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("marks an overdue task in words and says how many more there are", () => {
    render(<YourTasksCard work={{ rows: [row(1, { dueDate: "2026-12-01" })], total: 4, today: TODAY }} />);
    expect(screen.getByText("Overdue")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All your tasks, 3 more" })).toHaveAttribute("href", "/tasks");
  });

  it("has a see-all link with no count when nothing is left out", () => {
    render(<YourTasksCard work={{ rows: [row(1)], total: 1, today: TODAY }} />);
    expect(screen.getByRole("link", { name: "All your tasks" })).toBeInTheDocument();
  });
});

describe("TeamTasksCard", () => {
  it("has the counts line, the rows and a way to the Everyone list", () => {
    render(<TeamTasksCard work={{ rows: [row(1, { dueDate: "2026-12-01" }), row(2)], total: 8, overdue: 2, unassigned: 3, today: TODAY }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Team tasks" })).toBeInTheDocument();
    expect(screen.getByText("2 overdue · 3 unassigned")).toBeInTheDocument();
    expect(within(screen.getAllByRole("list")[0]).getAllByRole("link")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "All tasks, 6 more" })).toHaveAttribute("href", "/tasks?view=everyone");
  });

  it("leaves a zero out of the counts line, and the line out when both are zero", () => {
    const { unmount } = render(<TeamTasksCard work={{ rows: [row(1)], total: 1, overdue: 0, unassigned: 1, today: TODAY }} />);
    expect(screen.getByText("1 unassigned")).toBeInTheDocument();
    unmount();
    render(<TeamTasksCard work={{ rows: [row(1)], total: 1, overdue: 0, unassigned: 0, today: TODAY }} />);
    expect(screen.queryByText(/overdue|unassigned/)).not.toBeInTheDocument();
  });
});
