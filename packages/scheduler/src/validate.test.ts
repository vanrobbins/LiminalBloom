import { describe, expect, it } from "vitest";

import type { Day } from "./model";
import { block, person, sampleDay, slot } from "./testing";
import { validate } from "./validate";

const codes = (day: Day) => validate(day).map((i) => i.code);
const messages = (day: Day) => validate(day).map((i) => i.message);

describe("validate", () => {
  it("accepts a clean day", () => {
    expect(validate(sampleDay({ blocks: [block("x", "t1", ["a"]), block("w", "t2", [], { wholeTeam: true, span: 2 })] }))).toEqual([]);
  });

  it("checks times", () => {
    expect(messages(sampleDay({ slots: [slot("t1", 420, 480), slot("t2", 450, 510)] }))).toContain("Times can't overlap.");
    expect(messages(sampleDay({ slots: [slot("t1", 420, 420)] }))).toContain("A time ends after it starts.");
    expect(messages(sampleDay({ slots: [slot("t1", 422, 450)] }))).toContain("Use 5-minute steps.");
    const many = Array.from({ length: 49 }, (_, i) => slot(`s${i}`, i * 5, i * 5 + 5));
    expect(messages(sampleDay({ slots: many }))).toContain("A day holds up to 48 times.");
  });

  it("checks people", () => {
    expect(codes(sampleDay({ people: [person("a", " ")] }))).toContain("name");
    expect(codes(sampleDay({ people: [person("a", "x".repeat(41))] }))).toContain("name");
    expect(codes(sampleDay({ people: [person("a", "A", { arrivesAt: 423 })] }))).toContain("step");
    const twice = [person("a", "Ann", { userId: "u1" }), person("b", "Ann", { userId: "u1" })];
    expect(codes(sampleDay({ people: twice }))).toContain("duplicate_member");
    const two = [person("a", "A", { userId: null }), person("b", "B", { userId: null })];
    expect(codes(sampleDay({ people: two }))).toEqual([]);
    const hundredOne = Array.from({ length: 101 }, (_, i) => person(`p${i}`, `P${i}`, { position: i }));
    expect(messages(sampleDay({ people: hundredOne }))).toContain("A day holds up to 100 people.");
  });

  it("checks blocks", () => {
    expect(messages(sampleDay({ blocks: [block("x", "t1", ["a"], { label: " " })] }))).toContain("Give the block a label.");
    expect(codes(sampleDay({ blocks: [block("x", "t1", ["a"], { label: "x".repeat(61) })] }))).toContain("label");
    expect(codes(sampleDay({ blocks: [block("x", "t1", ["a"], { note: "x".repeat(301) })] }))).toContain("note");
    expect(codes(sampleDay({ blocks: [block("x", "nope", ["a"])] }))).toContain("start");
    expect(codes(sampleDay({ blocks: [block("x", "t4", ["a"], { span: 2 })] }))).toContain("extent");
    expect(codes(sampleDay({ blocks: [block("x", "t1", [])] }))).toContain("no_people");
    expect(codes(sampleDay({ blocks: [block("x", "t1", ["a"], { wholeTeam: true })] }))).toContain("whole_team_people");
    expect(codes(sampleDay({ blocks: [block("x", "t1", ["zz"])] }))).toContain("unknown_person");
    const lots = Array.from({ length: 401 }, (_, i) => block(`b${i}`, "t1", [], { wholeTeam: true }));
    expect(codes(sampleDay({ blocks: lots }))).toContain("too_many_blocks");
  });

  it("refuses double-booking, naming the person and the time", () => {
    const day = sampleDay({ blocks: [block("x", "t1", ["a"], { span: 2 }), block("y", "t2", ["a", "b"])] });
    expect(messages(day)).toEqual(["Ann is already in a block at 7:30 AM."]);
    expect(validate(sampleDay({ blocks: [block("x", "t1", ["a"]), block("y", "t2", ["a"])] }))).toEqual([]);
  });

  it("refuses a named block that overlaps a whole-team block", () => {
    const day = sampleDay({ blocks: [block("w", "t1", [], { wholeTeam: true, span: 2 }), block("y", "t2", ["b"])] });
    expect(messages(day)).toEqual(["Bo is already in a block at 7:30 AM."]);
  });

  it("refuses two whole-team blocks that overlap", () => {
    const day = sampleDay({ blocks: [block("w1", "t1", [], { wholeTeam: true, span: 2 }), block("w2", "t2", [], { wholeTeam: true })] });
    expect(codes(day)).toEqual(["whole_team_overlap"]);
    const noOne = sampleDay({ people: [], blocks: day.blocks });
    expect(codes(noOne)).toEqual(["whole_team_overlap"]);
  });

  it("lets a late arrival be in a named block over a whole-team block they weren't in for", () => {
    const people = [person("a", "Ann", { position: 0 }), person("b", "Bo", { position: 1, arrivesAt: 450 })];
    const day = sampleDay({ people, blocks: [block("w", "t1", [], { wholeTeam: true, span: 2 }), block("y", "t2", ["b"])] });
    expect(validate(day)).toEqual([]);
  });

  it("refuses a person in a block that starts before they arrive", () => {
    const people = [person("a", "Ann", { position: 0, arrivesAt: 480 })];
    expect(messages(sampleDay({ people, blocks: [block("x", "t2", ["a"])] }))).toEqual(["Ann arrives at 8:00 AM."]);
    expect(validate(sampleDay({ people, blocks: [block("x", "t3", ["a"])] }))).toEqual([]);
  });

  it("checks links", () => {
    const x = block("x", "t1", ["a"]);
    expect(codes(sampleDay({ blocks: [x], links: [{ blockId: "x", taskId: "k" }, { blockId: "x", taskId: "k" }] }))).toContain("duplicate_link");
    const links = Array.from({ length: 21 }, (_, i) => ({ blockId: "x", taskId: `k${i}` }));
    expect(messages(sampleDay({ blocks: [x], links }))).toContain("A block holds up to 20 tasks.");
    expect(codes(sampleDay({ links: [{ blockId: "gone", taskId: "k" }] }))).toContain("link_block");
  });

  it("caps people named in blocks", () => {
    const people = Array.from({ length: 100 }, (_, i) => person(`p${i}`, `P${i}`, { position: i }));
    const ids = people.map((p) => p.id);
    const slots = Array.from({ length: 48 }, (_, i) => slot(`s${i}`, i * 30));
    const blocks = Array.from({ length: 51 }, (_, i) => block(`b${i}`, `s${i % 48}`, ids));
    expect(codes(sampleDay({ people, slots, blocks }))).toContain("too_many_block_people");
  });
});
