import { describe, expect, it } from "vitest";

import type { Day } from "./model";
import {
  addBlock, addPerson, addSlot, deleteBlock, deletePerson, deleteSlot, link, movePerson, retimeSlot, unlink, updateBlock, updatePerson,
  type Result,
} from "./ops";
import { block, person, sampleDay, slot } from "./testing";
import { validate } from "./validate";

function ok(r: Result): Day {
  if (!r.ok) throw new Error(r.issues.join(" "));
  expect(validate(r.day)).toEqual([]);
  return r.day;
}
const issues = (r: Result) => (r.ok ? [] : r.issues);

describe("blocks", () => {
  it("adds, updates and moves a block", () => {
    let day = ok(addBlock(sampleDay(), { id: "x", startSlotId: "t1", label: "Set", personIds: ["a"] }));
    expect(day.blocks).toHaveLength(1);
    day = ok(updateBlock(day, "x", { span: 2, label: "Refold" }));
    expect(day.blocks[0]).toMatchObject({ span: 2, label: "Refold" });
    day = ok(updateBlock(day, "x", { startSlotId: "t3" }));
    expect(day.blocks[0].startSlotId).toBe("t3");
  });
  it("refuses a move or add that breaks a rule, naming it", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"]), block("y", "t2", ["a"])] });
    expect(issues(updateBlock(day, "y", { startSlotId: "t1" }))).toEqual(["Ann is already in a block at 7:00 AM."]);
    expect(issues(updateBlock(day, "y", { span: 4 }))).toContain("A block can't run past the last time.");
    expect(issues(addBlock(day, { id: "z", startSlotId: "t3", label: "", personIds: ["b"] }))).toEqual(["Give the block a label."]);
    expect(issues(updateBlock(day, "nope", {}))).toEqual(["That block isn't on this day."]);
  });
  it("makes a block whole-team by clearing its people", () => {
    const day = ok(updateBlock(sampleDay({ blocks: [block("x", "t1", ["a", "b"])] }), "x", { wholeTeam: true }));
    expect(day.blocks[0].personIds).toEqual([]);
  });
  it("deletes a block with its links", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"])], links: [{ blockId: "x", taskId: "k" }] });
    expect(ok(deleteBlock(day, "x"))).toMatchObject({ blocks: [], links: [] });
  });
  it("links and unlinks tasks, refusing the 21st", () => {
    let day = sampleDay({ blocks: [block("x", "t1", ["a"])] });
    day = ok(link(day, "x", "k"));
    expect(ok(link(day, "x", "k")).links).toHaveLength(1);
    expect(ok(unlink(day, "x", "k")).links).toEqual([]);
    for (let i = 0; i < 19; i++) day = ok(link(day, "x", `k${i}`));
    expect(issues(link(day, "x", "last"))).toEqual(["A block holds up to 20 tasks."]);
  });
});

describe("people", () => {
  it("adds, renames and reorders", () => {
    let day = ok(addPerson(sampleDay(), { id: "d", name: "Di" }));
    expect(day.people.map((p) => p.position)).toEqual([0, 1, 2, 3]);
    day = ok(updatePerson(day, "d", { name: "Dee", arrivesAt: 480 }));
    day = ok(movePerson(day, "d", 0));
    expect(day.people.map((p) => p.id)).toEqual(["d", "a", "b", "c"]);
    expect(day.people.map((p) => p.position)).toEqual([0, 1, 2, 3]);
  });
  it("refuses an arrival that leaves them in an earlier block", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"])] });
    expect(issues(updatePerson(day, "a", { arrivesAt: 480 }))).toEqual(["Ann arrives at 8:00 AM."]);
    expect(issues(addPerson(sampleDay({ people: Array.from({ length: 100 }, (_, i) => person(`p${i}`, `P${i}`, { position: i })) }), { id: "z", name: "Z" }))).toEqual(["A day holds up to 100 people."]);
  });
  it("drops blocks left empty when a person is removed, and closes up rows", () => {
    const day = sampleDay({
      blocks: [block("solo", "t1", ["a"]), block("pair", "t2", ["a", "b"]), block("w", "t3", [], { wholeTeam: true })],
      links: [{ blockId: "solo", taskId: "k" }],
    });
    const next = ok(deletePerson(day, "a"));
    expect(next.blocks.map((b) => b.id)).toEqual(["pair", "w"]);
    expect(next.blocks[0].personIds).toEqual(["b"]);
    expect(next.links).toEqual([]);
    expect(next.people.map((p) => p.position)).toEqual([0, 1]);
  });
});

describe("times", () => {
  it("adds a time in order, growing a block it falls inside", () => {
    const day = sampleDay({ slots: [slot("t1", 420), slot("t3", 480)], blocks: [block("x", "t1", ["a"], { span: 2 })] });
    const next = ok(addSlot(day, slot("t2", 450)));
    expect(next.slots.map((s) => s.id)).toEqual(["t1", "t2", "t3"]);
    expect(next.blocks[0].span).toBe(3);
    expect(ok(addSlot(day, slot("t4", 510))).blocks[0].span).toBe(2);
    expect(issues(addSlot(day, slot("bad", 420, 460)))).toContain("Times can't overlap.");
  });
  it("retimes without overlap or jumping", () => {
    const day = sampleDay();
    expect(ok(retimeSlot(day, "t1", 410, 440)).slots[0]).toMatchObject({ startsAt: 410, endsAt: 440 });
    expect(issues(retimeSlot(day, "t1", 420, 460))).toEqual(["Times can't overlap."]);
    expect(issues(retimeSlot(day, "t1", 600, 630))).toEqual(["A time can't move past another time."]);
  });
  it("refuses a retime that makes someone arrive late for a block", () => {
    const early = sampleDay({ slots: [slot("t1", 420), slot("t2", 480)], people: [person("a", "Ann", { arrivesAt: 480 })], blocks: [block("x", "t2", ["a"])] });
    expect(issues(retimeSlot(early, "t2", 450, 480))).toEqual(["Ann arrives at 8:00 AM."]);
  });

  describe("deleteSlot", () => {
    it("moves a block that starts there to the next time, one shorter", () => {
      const day = sampleDay({ blocks: [block("x", "t2", ["a"], { span: 3 })] });
      const next = ok(deleteSlot(day, "t2"));
      expect(next.blocks[0]).toMatchObject({ startSlotId: "t3", span: 2 });
      expect(next.slots.map((s) => s.id)).toEqual(["t1", "t3", "t4"]);
      expect(next.slots[1]).toMatchObject({ startsAt: 480, endsAt: 510 });
    });
    it("moves a one-time block to the next time", () => {
      const next = ok(deleteSlot(sampleDay({ blocks: [block("x", "t2", ["a"])] }), "t2"));
      expect(next.blocks[0]).toMatchObject({ startSlotId: "t3", span: 1 });
    });
    it("moves a one-time block to the previous time at the end", () => {
      const next = ok(deleteSlot(sampleDay({ blocks: [block("x", "t4", ["a"])] }), "t4"));
      expect(next.blocks[0]).toMatchObject({ startSlotId: "t3", span: 1 });
    });
    it("shrinks a block that started earlier and covers it, leaves others alone", () => {
      const day = sampleDay({ blocks: [block("x", "t1", ["a"], { span: 3 }), block("y", "t1", ["b"]), block("z", "t4", ["c"])] });
      const next = ok(deleteSlot(day, "t2"));
      expect(next.blocks.map((b) => [b.id, b.startSlotId, b.span])).toEqual([["x", "t1", 2], ["y", "t1", 1], ["z", "t4", 1]]);
    });
    it("follows the same rules for whole-team blocks", () => {
      const next = ok(deleteSlot(sampleDay({ blocks: [block("w", "t1", [], { wholeTeam: true, span: 2 })] }), "t1"));
      expect(next.blocks[0]).toMatchObject({ startSlotId: "t2", span: 1 });
    });
    it("deletes the blocks (and links) only when it was the last time", () => {
      const day = sampleDay({ slots: [slot("t1", 420)], blocks: [block("x", "t1", ["a"])], links: [{ blockId: "x", taskId: "k" }] });
      expect(ok(deleteSlot(day, "t1"))).toMatchObject({ slots: [], blocks: [], links: [] });
    });
    it("refuses a delete that would double-book someone, in words", () => {
      const day = sampleDay({ blocks: [block("x", "t2", ["a"]), block("y", "t3", ["a"])] });
      expect(issues(deleteSlot(day, "t2"))).toEqual(["Ann is already in a block at 8:00 AM."]);
      const wt = sampleDay({ blocks: [block("x", "t2", ["a"]), block("w", "t3", [], { wholeTeam: true })] });
      expect(issues(deleteSlot(wt, "t2"))).toHaveLength(1);
    });
    it("refuses an unknown time", () => {
      expect(issues(deleteSlot(sampleDay(), "nope"))).toEqual(["That time isn't on this day."]);
    });
  });
});

describe("a run of edits", () => {
  it("keeps the day valid after every step that is allowed", () => {
    let day = sampleDay();
    const steps: Result[] = [];
    const run = (f: (d: Day) => Result) => {
      const r = f(day);
      steps.push(r);
      if (r.ok) day = r.day;
    };
    run((d) => addBlock(d, { id: "x", startSlotId: "t1", label: "A", personIds: ["a", "b"], span: 2 }));
    run((d) => addBlock(d, { id: "y", startSlotId: "t2", label: "B", personIds: ["b"] }));
    run((d) => addBlock(d, { id: "w", startSlotId: "t3", label: "W", wholeTeam: true, span: 2 }));
    run((d) => deleteSlot(d, "t1"));
    run((d) => deletePerson(d, "b"));
    run((d) => addSlot(d, slot("t5", 540)));
    expect(steps.filter((s) => !s.ok).length).toBeGreaterThan(0);
    expect(validate(day)).toEqual([]);
  });
});
