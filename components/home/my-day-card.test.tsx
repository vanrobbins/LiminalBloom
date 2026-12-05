import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { MyDayHub } from "@/lib/my-day/queries";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));

import { MyDayCard } from "./my-day-card";

const block = (i: number, over = {}) => ({ id: `b${i}`, startsAt: 360 + i * 60, endsAt: 420 + i * 60, label: `Block ${i}`, others: [], wholeTeam: false, openTasks: 0, now: false, ...over });
const hub = (blocks: MyDayHub["blocks"], unscheduled = 0): MyDayHub => ({ today: "2026-12-05", window: "during", blocks, unscheduled });

describe("MyDayCard", () => {
  it("shows a line per block with time, who, tasks and Now", () => {
    render(<MyDayCard hub={hub([block(0, { now: true, others: ["Jo"], openTasks: 2 }), block(1, { wholeTeam: true, openTasks: 1 }), block(2)])} />);
    expect(screen.getByText(/6:00–7:00 AM · Block 0/)).toBeInTheDocument();
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.getByText("With Jo · 2 tasks")).toBeInTheDocument();
    expect(screen.getByText("With the whole team · 1 task")).toBeInTheDocument();
    expect(screen.getByText("On your own")).toBeInTheDocument();
  });

  it("caps at five, counts the rest and the unscheduled, and only links out", () => {
    render(<MyDayCard hub={hub([0, 1, 2, 3, 4, 5, 6].map((i) => block(i)), 3)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("2 more today")).toBeInTheDocument();
    expect(screen.getByText("Not on the schedule: 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open My Day" })).toHaveAttribute("href", "/my-day");
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
