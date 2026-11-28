import { describe, expect, it } from "vitest";

import { apply } from "./commands";
import { runRacks } from "./commands-runs";
import { parseChangeSet } from "./change-schema";
import { emptyChanges } from "./diff";
import { byShownName, locationName, looseName, planogramName, shownName } from "./run-names";
import { face, fixture, store } from "./test-layouts";
import type { Layout } from "./types";

let n = 0;
const newId = () => `id-${++n}`;

const runs = [{ id: "run", name: "Back wall run" }];
const inRun = (runIndex: number, name: string | null = null) => ({ name, runId: "run", runIndex });

const frame = (id: string, x: number, name = id) => fixture({ id, type: "frame_rack", name, x, y: 120, width: 48, depth: 24 });
const layoutWith = (...racks: ReturnType<typeof frame>[]): Layout => ({
  ...store(),
  fixtures: racks,
  faces: racks.map((r) => face({ id: `${r.id}-face`, fixtureId: r.id, side: "front", columns: 8, rows: 1 })),
});

describe("shownName", () => {
  it("is a rack's own name, or the run's with its place counted from 1", () => {
    expect(shownName(runs, { name: "Rack 4", runId: null, runIndex: null })).toBe("Rack 4");
    expect(shownName(runs, inRun(2))).toBe("Back wall run · 3");
    expect(shownName(runs, inRun(0, "Corner rack"))).toBe("Corner rack");
  });

  it("sorts by the shown name the way people count", () => {
    const racks = [inRun(9), inRun(1), { name: "Cash wrap", runId: null, runIndex: null }];
    expect(byShownName(runs, racks).map((r) => shownName(runs, r))).toEqual(["Back wall run · 2", "Back wall run · 10", "Cash wrap"]);
  });
});

describe("locationName", () => {
  it("names the run and then the rack's own name or place; a loose rack goes by its name", () => {
    expect(locationName(runs, inRun(2, "Rack 3"))).toBe("Back wall run · Rack 3");
    expect(locationName(runs, inRun(2))).toBe("Back wall run · 3");
    expect(locationName(runs, { name: "Cash wrap", runId: null, runIndex: null })).toBe("Cash wrap");
  });
});

describe("looseName and planogramName", () => {
  it("a rack leaving a run is named '{Run} {position}'", () => {
    expect(looseName(runs, inRun(2))).toBe("Back wall run 3");
    expect(looseName(runs, inRun(2, "Mine"))).toBe("Mine");
  });

  it("stays within 60 characters", () => {
    const long = [{ id: "run", name: "x".repeat(60) }];
    expect(looseName(long, inRun(4)).length).toBe(60);
  });

  it("a planogram in a run is called by the run", () => {
    expect(planogramName(runs, inRun(0, "Rack 1"))).toBe("Back wall run");
    expect(planogramName(runs, { name: "Cash wrap", runId: null, runIndex: null })).toBe("Cash wrap");
  });
});

describe("setRunName", () => {
  it("renames the run, trimmed and cut to 60", () => {
    const linked = apply(layoutWith(frame("a", 100), frame("b", 148)), { type: "linkRun", ids: ["a", "b"] }, newId);
    const runId = linked.frameRuns[0].id;
    expect(apply(linked, { type: "setRunName", runId, name: "  Window run " }, newId).frameRuns[0].name).toBe("Window run");
    expect(apply(linked, { type: "setRunName", runId, name: "y".repeat(80) }, newId).frameRuns[0].name).toHaveLength(60);
    expect(apply(linked, { type: "setRunName", runId: "nope", name: "Z" }, newId)).toEqual(linked);
  });

  it("is accepted by the save schema, which wants a run name and allows no rack name only on the wire", () => {
    const run = { id: crypto.randomUUID(), name: " Back wall ", startIndex: 0, version: 1 };
    expect(parseChangeSet({ ...emptyChanges(), frameRuns: [{ item: run, expectedVersion: 1 }] })?.frameRuns[0].item.name).toBe("Back wall");
    expect(parseChangeSet({ ...emptyChanges(), frameRuns: [{ item: { ...run, name: "  " }, expectedVersion: 1 }] })).toBeNull();
    expect(parseChangeSet({ ...emptyChanges(), frameRuns: [{ item: { id: run.id, startIndex: 0, version: 1 }, expectedVersion: 1 }] })).toBeNull();
  });
});

describe("naming as racks join and leave", () => {
  it("linking names the new run after its first rack and the racks go by the run", () => {
    const linked = apply(layoutWith(frame("a", 100, "Window 1"), frame("b", 148, "Window 2")), { type: "linkRun", ids: ["a", "b"] }, newId);
    expect(linked.frameRuns[0].name).toBe("Window 1");
    expect(linked.fixtures.map((f) => f.name)).toEqual([null, null]);
  });

  it("adding a rack to a lone rack starts a run named for it; a rack added to a run has no name", () => {
    const first = apply(layoutWith(frame("a", 100, "Window 1")), { type: "addRackToRun", rackId: "a", side: "right" }, newId);
    expect(first.frameRuns[0].name).toBe("Window 1");
    const second = apply(first, { type: "addRackToRun", rackId: first.fixtures[1].id, side: "right" }, newId);
    expect(second.fixtures.map((f) => f.name)).toEqual([null, null, null]);
    expect(second.frameRuns).toHaveLength(1);
  });

  it("joining keeps the name of the run that keeps its id, and a loose rack goes by it", () => {
    const run = apply(layoutWith(frame("a", 100, "Window 1"), frame("b", 148, "Window 2"), frame("c", 196, "Loose")), { type: "linkRun", ids: ["a", "b"] }, newId);
    const named = apply(run, { type: "setRunName", runId: run.frameRuns[0].id, name: "Window run" }, newId);
    const joined = apply(named, { type: "joinRun", rackId: "c", targetId: "b", side: "right" }, newId);
    expect(joined.frameRuns.map((r) => r.name)).toEqual(["Window run"]);
    expect(joined.fixtures.find((f) => f.id === "c")).toMatchObject({ name: null, runIndex: 2 });
  });

  it("two lone racks that join make a run named after the first", () => {
    const joined = apply(layoutWith(frame("a", 100, "Window 1"), frame("b", 148, "Window 2")), { type: "joinRun", rackId: "b", targetId: "a", side: "right" }, newId);
    expect(joined.frameRuns.map((r) => r.name)).toEqual(["Window 1"]);
  });

  it("a rack that leaves with no name of its own is named '{Run} {position}'; one with a name keeps it", () => {
    const linked = apply(layoutWith(frame("a", 100), frame("b", 148), frame("c", 196)), { type: "linkRun", ids: ["a", "b", "c"] }, newId);
    const runId = linked.frameRuns[0].id;
    const renamed = apply(linked, { type: "setRunName", runId, name: "Back" }, newId);
    const out = apply(renamed, { type: "removeFromRun", rackId: "c" }, newId);
    expect(out.fixtures.find((f) => f.id === "c")).toMatchObject({ name: "Back 3", runId: null });
    const own = apply(renamed, { type: "updateFixture", id: "c", changes: { name: "Mine" } }, newId);
    expect(apply(own, { type: "removeFromRun", rackId: "c" }, newId).fixtures.find((f) => f.id === "c")?.name).toBe("Mine");
  });

  it("a run left with one rack dissolves and both racks are named", () => {
    const linked = apply(layoutWith(frame("a", 100, "Window 1"), frame("b", 148)), { type: "linkRun", ids: ["a", "b"] }, newId);
    const out = apply(linked, { type: "removeFromRun", rackId: "a" }, newId);
    expect(out.frameRuns).toEqual([]);
    expect(out.fixtures.map((f) => f.name)).toEqual(["Window 1 1", "Window 1 2"]);
    expect(runRacks(out, linked.frameRuns[0].id)).toEqual([]);
  });

  it("naming a rack from a run's panel and clearing it goes back to the run's name", () => {
    const linked = apply(layoutWith(frame("a", 100), frame("b", 148)), { type: "linkRun", ids: ["a", "b"] }, newId);
    const named = apply(linked, { type: "updateFixture", id: "b", changes: { name: " Mine " } }, newId);
    expect(named.fixtures[1].name).toBe("Mine");
    expect(apply(named, { type: "updateFixture", id: "b", changes: { name: null } }, newId).fixtures[1].name).toBeNull();
    // A rack outside a run can't go without a name.
    expect(apply(layoutWith(frame("a", 100, "Solo")), { type: "updateFixture", id: "a", changes: { name: null } }, newId).fixtures[0].name).toBe("Solo");
  });
});
