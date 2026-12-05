import { describe, expect, it } from "vitest";

import { countChanges, diff, isEmpty } from "./diff";
import { block, sampleDay, slot } from "./testing";

describe("diff", () => {
  it("is empty when nothing changed, even for a copy", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a", "b"])] });
    expect(isEmpty(diff(day, structuredClone(day)))).toBe(true);
    expect(isEmpty(diff(day, { ...day, version: 9 }))).toBe(true);
  });
  it("ignores the order of a block's people", () => {
    const base = sampleDay({ blocks: [block("x", "t1", ["a", "b"])] });
    expect(isEmpty(diff(base, { ...base, blocks: [block("x", "t1", ["b", "a"])] }))).toBe(true);
  });
  it("carries upserts and deletes by id", () => {
    const base = sampleDay({ blocks: [block("x", "t1", ["a"]), block("y", "t2", ["b"])] });
    const next = sampleDay({ slots: [...base.slots, slot("t5", 540)], blocks: [block("x", "t1", ["a"], { label: "New" }), block("z", "t3", ["c"])] });
    const c = diff(base, next);
    expect(c.slots.upserts.map((s) => s.id)).toEqual(["t5"]);
    expect(c.blocks.upserts.map((b) => b.id)).toEqual(["x", "z"]);
    expect(c.blocks.deletes).toEqual(["y"]);
    expect(c.priorities).toBeUndefined();
  });
  it("sends the people whose rows moved when the order changes", () => {
    const base = sampleDay();
    const next = { ...base, people: [{ ...base.people[1], position: 0 }, { ...base.people[0], position: 1 }, base.people[2]] };
    expect(diff(base, next).people.upserts.map((p) => p.id)).toEqual(["b", "a"]);
  });
  it("sends link adds and removes, and the priorities line", () => {
    const base = sampleDay({ blocks: [block("x", "t1", ["a"])], links: [{ blockId: "x", taskId: "old" }] });
    const next = { ...base, links: [{ blockId: "x", taskId: "new" }], priorities: "Flip Yoga" };
    const c = diff(base, next);
    expect(c.links).toEqual({ adds: [{ blockId: "x", taskId: "new" }], removes: [{ blockId: "x", taskId: "old" }] });
    expect(c.priorities).toBe("Flip Yoga");
    expect(diff(next, base).priorities).toBeNull();
    expect(countChanges(c)).toBe(3);
  });
});
