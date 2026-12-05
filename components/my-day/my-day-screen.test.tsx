import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/(app)/tasks/actions", () => ({ completeTaskAction: vi.fn() }));

import { task } from "@/components/tasks/test-task";
import type { MyDayBlock, MyDayView } from "@/lib/my-day/types";

import { MyDayScreen } from "./my-day-screen";

const block = (over: Partial<MyDayBlock> = {}): MyDayBlock => ({ id: "b1", startsAt: 540, endsAt: 600, label: "Refold", note: null, category: { name: "Refold", hue: 30 }, wholeTeam: false, others: [], tasks: [], now: false, ...over });
const view = (over: Partial<MyDayView> = {}): MyDayView => ({ day: "2026-12-09", today: "2026-12-09", onDay: true, priorities: null, arrivesAt: null, coworkers: [], wholeTeam: false, blocks: [block()], next: null, unscheduled: [], ...over });

describe("MyDayScreen", () => {
  it("marks the current block Now, and only that one", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ blocks: [block({ now: true }), block({ id: "b2", label: "Set", now: false })] })} />);
    expect(screen.getAllByText("Now")).toHaveLength(1);
  });

  it("says who the block is with, in words", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ blocks: [block({ others: ["Sam", "Lee"] }), block({ id: "b2", wholeTeam: true })] })} />);
    expect(screen.getByText("With Sam and Lee")).toBeInTheDocument();
    expect(screen.getByText("With the whole team")).toBeInTheDocument();
  });

  it("says On your own, Working with, and the Back at gap", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ coworkers: ["Jo", "Sam"], blocks: [block(), block({ id: "b2", label: "Set", startsAt: 660, endsAt: 720 })] })} />);
    expect(screen.getAllByText("On your own")).toHaveLength(2);
    expect(screen.getByText("Working with Jo and Sam")).toBeInTheDocument();
    expect(screen.getByText("Back at 11:00 AM")).toBeInTheDocument();
  });

  it("shows no gap divider under 30 minutes", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ blocks: [block(), block({ id: "b2", label: "Set", startsAt: 620, endsAt: 700 })] })} />);
    expect(screen.queryByText(/Back at/)).toBeNull();
  });

  it("task rows link to Tasks, show due, and badge only overdue or in progress", () => {
    const mk = (id: string, over = {}) => ({ task: task({ id, title: `T${id[0]}`, ...over }), location: null });
    const a = mk("1".repeat(8) + "-1111-4111-8111-111111111111", { state: "not_started", dueDate: "2026-12-20" });
    const b = mk("2".repeat(8) + "-2222-4222-8222-222222222222", { state: "in_progress", dueDate: null });
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ blocks: [block({ tasks: [a, b] })] })} />);
    expect(screen.getByRole("link", { name: "T1" })).toHaveAttribute("href", `/tasks?open=${a.task.id}`);
    expect(screen.getByText(/Due Dec 20/)).toBeInTheDocument();
    expect(document.querySelectorAll("[data-task-status]")).toHaveLength(1);
  });

  it("tints by the package colors and keeps the category word", () => {
    const { container } = render(<MyDayScreen viewerId="u1" canManage={false} view={view()} />);
    expect(container.querySelector<HTMLElement>("[data-block]")!.style.getPropertyValue("--block-bg")).toContain("oklch");
    expect(screen.getByText("Refold", { selector: "span" })).toBeInTheDocument();
  });

  it("lists linked tasks with their place", () => {
    const t = task({ title: "Reset the front table" });
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ blocks: [block({ tasks: [{ task: t, location: { words: "Front table, Zone A", href: "/planograms/x" } }] })] })} />);
    const list = screen.getByRole("list", { name: "Tasks" });
    expect(within(list).getByText("Reset the front table")).toBeInTheDocument();
    expect(within(list).getByRole("link", { name: "Front table, Zone A" })).toHaveAttribute("href", "/planograms/x");
  });

  it("off the day: says so and points at the next day", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ onDay: false, blocks: [], next: { day: "2026-12-11", startsAt: 420 } })} />);
    expect(screen.getByText("You're not on the VM schedule today.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fri, Dec 11" })).toHaveAttribute("href", "/my-day?day=2026-12-11");
    expect(screen.getByText(/Your next day is/)).toHaveTextContent("starting at 7:00");
  });

  it("off the day with no next day", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ onDay: false, blocks: [], next: null })} />);
    expect(screen.getByText(/Nothing on the schedule for you/)).toBeInTheDocument();
  });

  it("lists unscheduled tasks, linking to Tasks", () => {
    const t = task({ id: "22222222-2222-4222-8222-222222222222", title: "Count the wall" });
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ unscheduled: [t] })} />);
    expect(screen.getByRole("link", { name: /Count the wall/ })).toHaveAttribute("href", `/tasks?open=${t.id}`);
  });

  it("links to the full schedule on the shown day", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ day: "2026-12-10" })} />);
    expect(screen.getByRole("link", { name: "Full schedule" })).toHaveAttribute("href", "/schedule?view=day&day=2026-12-10");
  });

  it("navigates by day; Today is the bare address", () => {
    render(<MyDayScreen viewerId="u1" canManage={false} view={view({ day: "2026-12-10" })} />);
    expect(screen.getByRole("link", { name: "Previous day" })).toHaveAttribute("href", "/my-day");
    expect(screen.getByRole("link", { name: "Next day" })).toHaveAttribute("href", "/my-day?day=2026-12-11");
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("href", "/my-day");
  });
});
