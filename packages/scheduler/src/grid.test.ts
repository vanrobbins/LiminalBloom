import { describe, expect, it } from "vitest";

import { blockExtent, covers, freePeople, placeBlocks, whyNotFree } from "./grid";
import { block, person, sampleDay, slot } from "./testing";

describe("placeBlocks", () => {
  it("joins neighbour rows into one rectangle", () => {
    const day = sampleDay({ blocks: [block("x", "t2", ["a", "b"], { span: 2 })] });
    expect(placeBlocks(day)).toEqual([{ blockId: "x", row: 1, col: 2, rowSpan: 2, colSpan: 2, personIds: ["a", "b"], alsoIds: [] }]);
  });
  it("splits people who aren't neighbours into pieces that name the others", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a", "c"])] });
    const pieces = placeBlocks(day);
    expect(pieces).toHaveLength(2);
    expect(pieces[0]).toMatchObject({ row: 1, rowSpan: 1, personIds: ["a"], alsoIds: ["c"] });
    expect(pieces[1]).toMatchObject({ row: 3, personIds: ["c"], alsoIds: ["a"] });
  });
  it("spans every arrived row for a whole-team block, leaving late arrivals out", () => {
    const people = [person("a", "Ann", { position: 0 }), person("b", "Bo", { position: 1, arrivesAt: 480 }), person("c", "Cy", { position: 2 })];
    const day = sampleDay({ people, blocks: [block("w", "t1", [], { wholeTeam: true, span: 2 })] });
    const pieces = placeBlocks(day);
    expect(pieces.map((p) => [p.row, p.rowSpan])).toEqual([[1, 1], [3, 1]]);
    const later = sampleDay({ people, blocks: [block("w", "t3", [], { wholeTeam: true })] });
    expect(placeBlocks(later)).toHaveLength(1);
    expect(placeBlocks(later)[0]).toMatchObject({ row: 1, rowSpan: 3 });
  });
  it("counts columns by time order even with gaps between times", () => {
    const day = sampleDay({ slots: [slot("t1", 420), slot("t2", 540), slot("t3", 600)], blocks: [block("x", "t2", ["a"], { span: 2 })] });
    expect(placeBlocks(day)[0]).toMatchObject({ col: 2, colSpan: 2 });
  });
  it("leaves out a block that runs past the last time", () => {
    const day = sampleDay({ blocks: [block("x", "t4", ["a"], { span: 2 })] });
    expect(blockExtent(day, day.blocks[0])).toBeNull();
    expect(placeBlocks(day)).toEqual([]);
  });
});

describe("who is free", () => {
  const day = sampleDay({
    people: [person("a", "Ann", { position: 0 }), person("b", "Bo", { position: 1, arrivesAt: 480 }), person("c", "Cy", { position: 2 })],
    blocks: [block("x", "t2", ["a"], { span: 2 })],
  });
  it("names the block that has someone", () => {
    expect(whyNotFree(day, day.people[0], 2, 1)).toBe("Ann is already in a block at 8:00 AM.");
    expect(whyNotFree(day, day.people[0], 3, 1)).toBeNull();
  });
  it("names the arrival", () => {
    expect(whyNotFree(day, day.people[1], 0, 1)).toBe("Bo arrives at 8:00 AM.");
  });
  it("ignores the block being edited and lists who can join", () => {
    expect(whyNotFree(day, day.people[0], 1, 2, "x")).toBeNull();
    expect(freePeople(day, 1, 1).map((p) => p.id)).toEqual(["c"]);
  });
  it("counts whole-team blocks only for people arrived", () => {
    const withAll = { ...day, blocks: [block("w", "t1", [], { wholeTeam: true })] };
    expect(covers(withAll).get("b")).toBeUndefined();
    expect(covers(withAll).get("a")).toHaveLength(1);
  });
});
