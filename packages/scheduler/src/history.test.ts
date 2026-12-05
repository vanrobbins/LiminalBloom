import { describe, expect, it } from "vitest";

import { canRedo, canUndo, EMPTY_HISTORY, MAX_HISTORY, record, redo, undo, type History } from "./history";
import { addBlock, deleteSlot } from "./ops";
import { block, sampleDay } from "./testing";
import type { Day } from "./model";

const must = (r: ReturnType<typeof addBlock>): Day => {
  if (!r.ok) throw new Error(r.issues.join());
  return r.day;
};

describe("history", () => {
  it("undoes and redoes a change", () => {
    const d0 = sampleDay();
    const d1 = must(addBlock(d0, { id: "x", startSlotId: "t1", label: "A", personIds: ["a"] }));
    const h = record(EMPTY_HISTORY, d0, d1);
    expect(canUndo(h)).toBe(true);
    const u = undo(h, d1)!;
    expect(u.day.blocks).toEqual([]);
    expect(canRedo(u.history)).toBe(true);
    const r = redo(u.history, u.day)!;
    expect(r.day.blocks).toEqual(d1.blocks);
    expect(canUndo(r.history)).toBe(true);
  });
  it("ignores an edit that changed nothing and clears redo on a new edit", () => {
    const d0 = sampleDay();
    expect(record(EMPTY_HISTORY, d0, structuredClone(d0))).toBe(EMPTY_HISTORY);
    const d1 = must(addBlock(d0, { id: "x", startSlotId: "t1", label: "A", personIds: ["a"] }));
    const u = undo(record(EMPTY_HISTORY, d0, d1), d1)!;
    const d2 = must(addBlock(u.day, { id: "y", startSlotId: "t2", label: "B", personIds: ["b"] }));
    expect(record(u.history, u.day, d2).future).toEqual([]);
  });
  it("undoes a time delete whole, blocks and all", () => {
    const d0 = sampleDay({ blocks: [block("x", "t2", ["a"], { span: 2 })] });
    const r = deleteSlot(d0, "t2");
    const d1 = must(r);
    const u = undo(record(EMPTY_HISTORY, d0, d1), d1)!;
    expect(u.day.slots).toEqual(d0.slots);
    expect(u.day.blocks).toEqual(d0.blocks);
  });
  it("skips a replay when something it touched changed since", () => {
    const d0 = sampleDay({ blocks: [block("x", "t1", ["a"])] });
    const d1 = { ...d0, blocks: [{ ...d0.blocks[0], label: "Two" }] };
    const h = record(EMPTY_HISTORY, d0, d1);
    const moved = { ...d1, blocks: [{ ...d1.blocks[0], label: "Elsewhere" }] };
    const step = undo(h, moved)!;
    expect(step.skipped).toBe(true);
    expect(step.day).toBe(moved);
    expect(step.history.future).toEqual([]);
  });
  it("skips a replay that would break a rule", () => {
    const d0 = sampleDay({ blocks: [block("x", "t1", ["a"])] });
    const d1 = { ...d0, blocks: [] };
    const h = record(EMPTY_HISTORY, d0, d1);
    const blocked = { ...d1, people: [], blocks: [] }; // Ann is gone: restoring the block would name nobody real
    const step = undo(h, blocked)!;
    expect(step.skipped).toBe(true);
  });
  it("returns null with nothing to undo or redo and caps the past", () => {
    expect(undo(EMPTY_HISTORY, sampleDay())).toBeNull();
    expect(redo(EMPTY_HISTORY, sampleDay())).toBeNull();
    let h: History = EMPTY_HISTORY;
    let day = sampleDay();
    for (let i = 0; i < MAX_HISTORY + 20; i++) {
      const next = { ...day, priorities: `p${i}` };
      h = record(h, day, next);
      day = next;
    }
    expect(h.past).toHaveLength(MAX_HISTORY);
  });
});
