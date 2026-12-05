import { describe, expect, it } from "vitest";

import { personDay, vmWindowNow } from "./person-day";
import { nowMinutes } from "./time";
import { block, person, sampleDay } from "./testing";

describe("personDay", () => {
  it("keeps only blocks that name the person", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"]), block("y", "t2", ["b"]), block("z", "t3", ["a", "b"])] });
    expect(personDay(day, "a").blocks.map((b) => b.block.id)).toEqual(["x", "z"]);
    expect(personDay(day, "c").blocks).toEqual([]);
  });
  it("leaves out a whole-team block before arrival and keeps it at or after", () => {
    const people = [person("a", "Ann", { position: 0 }), person("b", "Bo", { position: 1, arrivesAt: 480 })];
    const day = sampleDay({ people, blocks: [block("w1", "t1", [], { wholeTeam: true }), block("w2", "t3", [], { wholeTeam: true })] });
    expect(personDay(day, "b").blocks.map((b) => b.block.id)).toEqual(["w2"]);
    expect(personDay(day, "a").blocks.map((b) => b.block.id)).toEqual(["w1", "w2"]);
    expect(personDay(day, "b").wholeTeam).toBe(true);
  });
  it("orders by start with gaps and reads times from the slots", () => {
    const day = sampleDay({ blocks: [block("late", "t4", ["a"]), block("early", "t1", ["a"], { span: 2 })] });
    const mine = personDay(day, "a");
    expect(mine.blocks.map((b) => [b.block.id, b.startsAt, b.endsAt])).toEqual([["early", 420, 480], ["late", 510, 540]]);
    expect([mine.firstStart, mine.lastEnd]).toEqual([420, 540]);
  });
  it("lists coworkers once, by first appearance, not the person or the whole team", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a", "c"]), block("y", "t2", ["a", "b", "c"]), block("w", "t3", [], { wholeTeam: true })] });
    const mine = personDay(day, "a");
    expect(mine.coworkers.map((p) => p.id)).toEqual(["c", "b"]);
    expect(mine.wholeTeam).toBe(true);
    expect(mine.blocks[2].others).toEqual([]);
  });
  it("has no window when there are no blocks", () => {
    const mine = personDay(sampleDay(), "a");
    expect([mine.firstStart, mine.lastEnd, mine.wholeTeam]).toEqual([null, null, false]);
  });
});

describe("vmWindowNow", () => {
  const window = { firstStart: 420, lastEnd: 540 };
  it("is before, during (start, gaps) and after (at the last end)", () => {
    expect(vmWindowNow(window, 419)).toBe("before");
    expect(vmWindowNow(window, 420)).toBe("during");
    expect(vmWindowNow(window, 500)).toBe("during");
    expect(vmWindowNow(window, 539)).toBe("during");
    expect(vmWindowNow(window, 540)).toBe("after");
    expect(vmWindowNow({ firstStart: null, lastEnd: null }, 500)).toBe("none");
  });
});

describe("nowMinutes", () => {
  it("reads the wall clock in the zone, with midnight as 0", () => {
    expect(nowMinutes("UTC", new Date("2026-12-09T00:05:00Z"))).toBe(5);
    expect(nowMinutes("America/Los_Angeles", new Date("2026-12-09T07:30:00Z"))).toBe(23 * 60 + 30);
    expect(nowMinutes("Asia/Tokyo", new Date("2026-12-09T15:00:00Z"))).toBe(0);
    expect(nowMinutes("Asia/Tokyo", new Date("2026-12-09T14:59:00Z"))).toBe(23 * 60 + 59);
  });
});
