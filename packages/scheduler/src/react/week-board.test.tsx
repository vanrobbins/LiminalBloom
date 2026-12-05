import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { block, person, sampleDay } from "../testing";
import { WeekBoard } from "./week-board";

const cats = [{ id: "k1", name: "Connect", hue: 210, position: 0, version: 1 }];

function week() {
  const day = sampleDay({
    day: "2026-12-09",
    blocks: [block("late", "t3", ["a"], { label: "Refold" }), block("early", "t1", ["a"], { label: "Denim" }), block("w", "t2", [], { wholeTeam: true, label: "Connect", categoryId: "k1" })],
  });
  day.people = [person("a", "Ann", { position: 0, userId: "u1" }), person("b", "Zed", { position: 1 }), person("c", "Bo", { position: 2, userId: "u2", arrivesAt: 600 })];
  return { start: "2026-12-07", days: [day], categories: cats };
}

describe("WeekBoard", () => {
  it("lists chips by time, members first", () => {
    render(<WeekBoard week={week()} canEdit={false} onOpenDay={vi.fn()} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("rowheader")[0].textContent)).toEqual(["Ann", "Bo", "Zed"]);
    const ann = within(rows[0]).getAllByRole("cell")[2].textContent;
    expect(ann?.indexOf("Denim")).toBeLessThan(ann?.indexOf("Connect") ?? 0);
    expect(ann?.indexOf("Connect")).toBeLessThan(ann?.indexOf("Refold") ?? 0);
    expect(ann).toContain("7:00 Denim");
  });

  it("shows a whole-team block on arrived rows only", () => {
    render(<WeekBoard week={week()} canEdit={false} onOpenDay={vi.fn()} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getAllByText(/Connect/).length).toBeGreaterThan(0);
    expect(within(rows[1]).queryByText(/Connect/)).toBeNull();
    expect(within(rows[2]).getAllByText(/Connect/).length).toBeGreaterThan(0);
  });

  it("says No VM time on empty days and offers New day to editors only", async () => {
    const onNewDay = vi.fn();
    const { unmount } = render(<WeekBoard week={week()} canEdit={false} onOpenDay={vi.fn()} onNewDay={onNewDay} />);
    expect(screen.getAllByText("No VM time")).toHaveLength(6);
    expect(screen.queryByRole("button", { name: /New day/ })).toBeNull();
    unmount();
    render(<WeekBoard week={week()} canEdit onOpenDay={vi.fn()} onNewDay={onNewDay} />);
    await userEvent.click(screen.getByRole("button", { name: "New day for Mon, Dec 7" }));
    expect(onNewDay).toHaveBeenCalledWith("2026-12-07");
  });

  it("opens the day from its header", async () => {
    const onOpenDay = vi.fn();
    render(<WeekBoard week={week()} canEdit={false} onOpenDay={onOpenDay} />);
    await userEvent.click(screen.getByRole("button", { name: "Wed, Dec 9" }));
    expect(onOpenDay).toHaveBeenCalledWith("2026-12-09");
  });
});
