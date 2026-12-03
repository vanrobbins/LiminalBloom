import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => false }));
vi.mock("@/app/(app)/tasks/actions", () => ({ startTaskAction: vi.fn(), completeTaskAction: vi.fn(), deleteTaskAction: vi.fn() }));

import { TasksScreen } from "./tasks-screen";
import { task, TODAY } from "./test-task";

beforeEach(() => vi.clearAllMocks());

const base = { view: "yours" as const, status: "open" as const, forId: null, forName: null, today: TODAY, tasks: [], completed: [], openTask: null, openId: null, viewerId: "u1", canManage: false };

describe("TasksScreen", () => {
  it("says what an empty Yours means", () => {
    render(<TasksScreen {...base} />);
    expect(screen.getByText("Nothing assigned to you.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
  });

  it("folds Completed under Yours, closed until asked", async () => {
    const done = task({ id: "22222222-2222-4222-8222-222222222222", title: "Old job", state: "complete", completedAt: new Date(), completedByName: "Sam" });
    render(<TasksScreen {...base} completed={[done]} />);
    expect(screen.queryByText("Old job")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Completed/ }));
    expect(screen.getByText("Old job")).toBeInTheDocument();
  });

  it("shows the Everyone filters, each with its own empty line", () => {
    render(<TasksScreen {...base} view="everyone" status="overdue" />);
    const group = screen.getByRole("group", { name: "Show" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Open", "Overdue", "Unassigned", "Complete"]);
    expect(screen.getByText("No overdue tasks.")).toBeInTheDocument();
  });

  it("moves between tabs and filters through the address", async () => {
    render(<TasksScreen {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Everyone" }));
    expect(router.push).toHaveBeenCalledWith("/tasks?view=everyone");
    router.push.mockClear();
    render(<TasksScreen {...base} view="everyone" />);
    await userEvent.click(screen.getAllByRole("button", { name: "Unassigned" })[0]);
    expect(router.push).toHaveBeenCalledWith("/tasks?view=everyone&status=unassigned");
  });

  it("opens the sheet from a row, and from ?open= for a task outside the list", async () => {
    const mine = task({ title: "Mine", assigneeId: "u1", assigneeName: "Sam" });
    const { unmount } = render(<TasksScreen {...base} tasks={[mine]} />);
    await userEvent.click(screen.getByRole("button", { name: /Mine/ }));
    expect(await screen.findByRole("dialog", { name: "Mine" })).toBeInTheDocument();
    unmount();
    const elsewhere = task({ id: "33333333-3333-4333-8333-333333333333", title: "Elsewhere" });
    render(<TasksScreen {...base} openTask={elsewhere} openId={elsewhere.id} />);
    expect(await screen.findByRole("dialog", { name: "Elsewhere" })).toBeInTheDocument();
  });

  it("names the planogram when narrowed to one", () => {
    render(<TasksScreen {...base} view="everyone" forId="f1" forName="Table 1" />);
    expect(screen.getByText(/Tasks for Table 1/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All tasks" })).toHaveAttribute("href", "/tasks?view=everyone");
  });
});
