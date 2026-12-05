import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { block, person, sampleDay } from "../testing";
import { ScheduleGrid } from "./schedule-grid";
import { SaveState } from "./save-state";

const cats = [{ id: "k1", name: "Connect", hue: 210, position: 0, version: 1 }];
const show = (day = sampleDay(), canEdit = true, extra = {}) => {
  const fns = { onOpenBlock: vi.fn(), onAddBlock: vi.fn(), onOpenPerson: vi.fn(), onOpenTime: vi.fn(), onAddPerson: vi.fn(), onAddTime: vi.fn() };
  render(<ScheduleGrid day={day} categories={cats} canEdit={canEdit} {...fns} {...extra} />);
  return fns;
};

describe("ScheduleGrid", () => {
  it("places a block over neighbouring rows and its times", () => {
    show(sampleDay({ blocks: [block("x", "t2", ["a", "b"], { span: 2, label: "Refold", categoryId: "k1" })] }));
    const chip = screen.getByRole("button", { name: /^Refold, 7:30–8:30 AM, Ann, Bo\.$/ });
    expect(chip).toHaveStyle({ gridRow: "2 / span 2", gridColumn: "3 / span 2" });
    expect(chip).toHaveTextContent("Connect");
  });

  it("splits a block whose people are not neighbours and names the others", () => {
    show(sampleDay({ blocks: [block("x", "t1", ["a", "c"], { label: "Set" })] }));
    expect(screen.getByRole("button", { name: "Set, 7:00–7:30 AM, Ann. Also: Cy." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set, 7:00–7:30 AM, Cy. Also: Ann." })).toBeInTheDocument();
  });

  it("spans a whole-team block over arrived rows only and hatches the rest", () => {
    const day = sampleDay({ blocks: [block("w", "t1", [], { wholeTeam: true, label: "Connect" })] });
    day.people[1] = person("b", "Bo", { position: 1, arrivesAt: 480 });
    show(day);
    expect(screen.getByRole("button", { name: "Connect, 7:00–7:30 AM, Ann. Also: Cy." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect, 7:00–7:30 AM, Cy. Also: Ann." })).toBeInTheDocument();
    expect(screen.getAllByText(/Bo at 7:(00|30) AM: Not in yet/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Add block for Bo at 7:00/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add block for Bo at 8:00 AM" })).toBeInTheDocument();
  });

  it("gives editors buttons for empty cells, names, times, and adding", async () => {
    const f = show();
    await userEvent.click(screen.getByRole("button", { name: "Add block for Ann at 7:00 AM" }));
    expect(f.onAddBlock).toHaveBeenCalledWith("a", "t1");
    await userEvent.click(screen.getByRole("button", { name: /^Bo/ }));
    expect(f.onOpenPerson).toHaveBeenCalledWith("b");
    await userEvent.click(screen.getByRole("button", { name: "7:30–8:00 AM" }));
    expect(f.onOpenTime).toHaveBeenCalledWith("t2");
    await userEvent.click(screen.getByRole("button", { name: "Add person" }));
    await userEvent.click(screen.getByRole("button", { name: "Add time" }));
    expect(f.onAddPerson).toHaveBeenCalled();
    expect(f.onAddTime).toHaveBeenCalled();
  });

  it("gives readers only the blocks", async () => {
    const f = show(sampleDay({ blocks: [block("x", "t1", ["a"])] }), false);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: /^x,/ }));
    expect(f.onOpenBlock).toHaveBeenCalledWith("x");
    expect(screen.queryByText("Add person")).toBeNull();
  });

  it("shows the task count and arrival", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"])], links: [{ blockId: "x", taskId: "k" }, { blockId: "x", taskId: "j" }] });
    day.people[0] = person("a", "Ann", { arrivesAt: 420 });
    show(day);
    expect(screen.getByText("2 tasks")).toBeInTheDocument();
    expect(screen.getByText("Arrives 7:00 AM")).toBeInTheDocument();
  });
});

describe("SaveState", () => {
  it("says each state in words and shows the conflict line", () => {
    const { rerender } = render(<SaveState status="saved" />);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    rerender(<SaveState status="saving" />);
    expect(screen.getByText("Saving…")).toBeInTheDocument();
    rerender(<SaveState status="retrying" notice="Someone else changed this day." />);
    expect(screen.queryByText("Not saved, trying again")).toBeNull();
    expect(screen.getByText("Someone else changed this day.")).toBeInTheDocument();
    rerender(<SaveState status="saved" notice="Someone else changed this day." />);
    expect(screen.queryByText("Saved")).toBeNull();
    rerender(<SaveState status="retrying" />);
    expect(screen.getByText("Not saved, trying again")).toBeInTheDocument();
  });
});
