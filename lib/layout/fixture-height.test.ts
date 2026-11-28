// Fixture height (0.7.1c spec §4.1): defaults in FIXTURE_RULES, new fixtures, and a run sharing one.

import { describe, expect, it } from "vitest";

import { apply } from "./commands";
import { newFixture } from "./factories";
import { FIXTURE_RULES } from "./fixtures";
import { FIXTURE_TYPES, type Fixture, type Layout } from "./types";
import { face, fixture, store } from "./test-layouts";
import { validate } from "./validate";

let n = 0;
const newId = () => `id-${++n}`;
const frame = (id: string, x: number, over: Partial<Fixture> = {}) => fixture({ id, type: "frame_rack", name: id, x, y: 120, width: 48, depth: 24, rotation: 0, ...over });
const layoutOf = (...racks: Fixture[]): Layout => ({
  ...store(),
  fixtures: racks,
  faces: racks.map((r) => face({ id: `${r.id}-rail`, fixtureId: r.id, side: "front", columns: 8, rows: 1 })),
  frameRuns: [{ id: "run", name: "Run", startIndex: 0, version: 1 }],
});
const inRun = (index: number) => ({ runId: "run", runIndex: index });

describe("FIXTURE_RULES height", () => {
  it("is 84 in for a wall bay, 54 for a rack and 60 for a frame rack, and none for the rest", () => {
    expect(FIXTURE_RULES.wall_bay.height).toBe(84);
    expect(FIXTURE_RULES.rack.height).toBe(54);
    expect(FIXTURE_RULES.frame_rack.height).toBe(60);
    for (const type of FIXTURE_TYPES.filter((t) => !["wall_bay", "rack", "frame_rack"].includes(t))) expect(FIXTURE_RULES[type].height).toBeUndefined();
  });

  it("is what a new fixture starts with, and null where there is none", () => {
    const made = (type: Parameters<typeof newFixture>[1]) => newFixture(store(), type, "x", { x: 100, y: 100 }, newId).fixture.height;
    expect(made("wall_bay")).toBe(84);
    expect(made("rack")).toBe(54);
    expect(made("frame_rack")).toBe(60);
    expect(made("table")).toBeNull();
  });
});

describe("updating a fixture's height", () => {
  it("sets it, rounded, and clears it", () => {
    const layout = { ...store(), fixtures: [fixture({ id: "t", height: null })] };
    const set = apply(layout, { type: "updateFixture", id: "t", changes: { height: 30.4 } }, newId);
    expect(set.fixtures[0].height).toBe(30);
    expect(apply(set, { type: "updateFixture", id: "t", changes: { height: null } }, newId).fixtures[0].height).toBeNull();
  });

  it("sets every rack of the run, whichever one it is set on", () => {
    const layout = layoutOf(frame("a", 100, inRun(0)), frame("b", 148, inRun(1)), frame("c", 196, inRun(2)));
    const next = apply(layout, { type: "updateFixture", id: "b", changes: { height: 72 } }, newId);
    expect(next.fixtures.map((f) => f.height)).toEqual([72, 72, 72]);
  });

  it("leaves a rack outside the run alone", () => {
    const layout = layoutOf(frame("a", 100, inRun(0)), frame("b", 148, inRun(1)), frame("loose", 400));
    const next = apply(layout, { type: "updateFixture", id: "a", changes: { height: 96 } }, newId);
    expect(next.fixtures.find((f) => f.id === "loose")?.height).toBe(60);
  });
});

describe("a run's one height", () => {
  it("is the run's when a rack joins it at the Link button", () => {
    const layout = layoutOf(frame("a", 100, { ...inRun(0), height: 90 }), frame("b", 148, { ...inRun(1), height: 90 }), frame("c", 400, { height: 40 }));
    const next = apply(layout, { type: "joinRun", rackId: "c", targetId: "b", side: "right" }, newId);
    expect(next.fixtures.map((f) => f.height)).toEqual([90, 90, 90]);
  });

  it("is the leading anchor's, whichever side the rack joins on", () => {
    const racks = () => [frame("a", 100, { ...inRun(0), height: 90 }), frame("b", 148, { ...inRun(1), height: 90 }), frame("c", 400, { height: 40 })];
    const right = apply(layoutOf(...racks()), { type: "joinRun", rackId: "c", targetId: "b", side: "right" }, newId);
    expect(right.fixtures.map((f) => f.height)).toEqual([90, 90, 90]);
    // On the left, the joining rack leads the run, so its height is the run's.
    const left = apply(layoutOf(...racks()), { type: "joinRun", rackId: "c", targetId: "a", side: "left" }, newId);
    expect(left.fixtures.map((f) => f.height)).toEqual([40, 40, 40]);
  });

  it("is the anchor's when loose racks are linked", () => {
    const layout = { ...layoutOf(frame("a", 100, { height: 80 }), frame("b", 148, { height: 50 })), frameRuns: [] };
    const next = apply(layout, { type: "linkRun", ids: ["a", "b"] }, newId);
    expect(next.fixtures.map((f) => f.height)).toEqual([80, 80]);
  });

  it("is the rack's when a new rack is added to it", () => {
    const layout = layoutOf(frame("a", 100, { ...inRun(0), height: 110 }), frame("b", 148, { ...inRun(1), height: 110 }));
    const next = apply(layout, { type: "addRackToRun", rackId: "b", side: "right" }, newId);
    expect(next.fixtures).toHaveLength(3);
    expect(next.fixtures.every((f) => f.height === 110)).toBe(true);
  });
});

describe("validating a height", () => {
  const heightIssues = (f: Fixture) => validate({ ...store(), fixtures: [f] }).filter((i) => i.kind === "height");

  it("requires one for a rack, a frame rack and a wall bay", () => {
    for (const type of ["rack", "frame_rack", "wall_bay"] as const) expect(heightIssues(fixture({ type, height: null }))).toHaveLength(1);
  });

  it("allows none on a table, a mannequin, a platform or a prop", () => {
    for (const type of ["table", "mannequin", "platform", "prop"] as const) expect(heightIssues(fixture({ type, height: null }))).toEqual([]);
  });

  it("keeps it between 6 in and 12 ft, whatever the type", () => {
    expect(heightIssues(fixture({ type: "table", height: 5 }))).toHaveLength(1);
    expect(heightIssues(fixture({ type: "table", height: 145 }))).toHaveLength(1);
    expect(heightIssues(fixture({ type: "table", height: 6 }))).toEqual([]);
    expect(heightIssues(fixture({ type: "wall_bay", height: 144 }))).toEqual([]);
  });
});
