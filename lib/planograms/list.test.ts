import { describe, expect, it } from "vitest";

import { face, fixture } from "@/lib/layout/test-layouts";
import { EMPTY_LAYOUT, type Layout } from "@/lib/layout/types";

import { planogramList } from "./list";

const layout: Layout = {
  ...EMPTY_LAYOUT,
  zones: [{ id: "z1", name: "Denim", type: "display", color: "zone-1", points: [], version: 1 }],
  fixtures: [
    fixture({ id: "bay", type: "wall_bay", name: "Denim Wall · Bay 3", zoneId: "z1" }),
    fixture({ id: "upper", type: "table", name: "Front Table set", zoneId: null }),
    fixture({ id: "lower", type: "table", name: "", tableSetId: "set", setSide: "front" }),
    fixture({ id: "prop", type: "prop", name: "Plant" }),
  ],
  faces: [face({ id: "f1", fixtureId: "bay", side: "front" }), face({ id: "f2", fixtureId: "upper" }), face({ id: "f3", fixtureId: "lower" })],
  tableSets: [{ id: "set", upperFixtureId: "upper", version: 1 }],
};

describe("planogramList", () => {
  it("groups fixtures with faces by zone, zoneless last, lower tables hidden", () => {
    const groups = planogramList(layout, [{ fixtureId: "bay", publishedVersion: 4, publishedAt: new Date("2026-10-08T12:00:00Z"), hasDraft: true, dueDate: "2026-10-15" }]);
    expect(groups.map((g) => [g.zoneName, g.items.map((i) => i.name)])).toEqual([
      ["Denim", ["Denim Wall · Bay 3"]],
      ["Not in a zone", ["Front Table set"]],
    ]);
    expect(groups[0].items[0]).toMatchObject({ typeLabel: "Wall bay", publishedVersion: 4, hasDraft: true, dueDate: "2026-10-15" });
    expect(groups[1].items[0]).toMatchObject({ publishedVersion: null, hasDraft: false, dueDate: null });
  });

  it("sorts zones and fixtures by name the way people count: Rack 2 before Rack 10", () => {
    const racks: Layout = {
      ...EMPTY_LAYOUT,
      zones: [
        { id: "zb", name: "Women", type: "display", color: "zone-1", points: [], version: 1 },
        { id: "za", name: "Men", type: "display", color: "zone-2", points: [], version: 1 },
      ],
      fixtures: ["Rack 10", "Rack 2", "Rack 7"].map((name, i) => fixture({ id: `r${i}`, type: "rack", name, zoneId: "za" })).concat(fixture({ id: "w", type: "rack", name: "Rack 1", zoneId: "zb" })),
      faces: ["r0", "r1", "r2", "w"].map((id) => face({ id: `f-${id}`, fixtureId: id, side: "front" })),
    };
    const groups = planogramList(racks, []);
    expect(groups.map((g) => [g.zoneName, g.items.map((i) => i.name)])).toEqual([
      ["Men", ["Rack 2", "Rack 7", "Rack 10"]],
      ["Women", ["Rack 1"]],
    ]);
  });

  it("lists a run once, by the run's name instead of its anchor's", () => {
    const run: Layout = {
      ...EMPTY_LAYOUT,
      fixtures: [
        fixture({ id: "a", type: "frame_rack", name: "Rack 1", runId: "run", runIndex: 0 }),
        fixture({ id: "b", type: "frame_rack", name: null, runId: "run", runIndex: 1 }),
      ],
      faces: ["a", "b"].map((id) => face({ id: `f-${id}`, fixtureId: id, side: "front" })),
      frameRuns: [{ id: "run", name: "Back wall run", startIndex: 0, version: 1 }],
    };
    expect(planogramList(run, []).flatMap((g) => g.items.map((i) => [i.fixtureId, i.name]))).toEqual([["a", "Back wall run"]]);
  });
});

describe("planogramList review words (0.7.5 spec §5.1)", () => {
  const now = new Date("2026-12-01T14:00:00Z");
  const round = (over: Partial<NonNullable<Parameters<typeof planogramList>[1][number]["review"]>>) => ({ state: "waiting" as const, sentByName: "Jo", sentNote: null, decidedByName: null, decidedNote: null, createdAt: new Date("2026-12-01T12:00:00Z"), ...over });
  const textOf = (summary: Partial<Parameters<typeof planogramList>[1][number]>) =>
    planogramList(layout, [{ fixtureId: "bay", publishedVersion: null, publishedAt: null, hasDraft: true, dueDate: null, ...summary }], now)
      .flatMap((g) => g.items)
      .find((i) => i.fixtureId === "bay")?.reviewText;

  it("words a waiting round and a sent-back round in place of Draft", () => {
    expect(textOf({ review: round({}) })).toBe("Waiting for review · Jo, 2 h ago");
    expect(textOf({ review: round({ state: "changes_requested", decidedByName: "Sam" }) })).toBe("Changes requested · Sam");
  });

  it("says nothing when no round applies: none, ended ones, or a sent-back round whose draft is gone", () => {
    expect(textOf({ review: null })).toBeNull();
    expect(textOf({})).toBeNull();
    expect(textOf({ review: round({ state: "withdrawn" }) })).toBeNull();
    expect(textOf({ review: round({ state: "published" }) })).toBeNull();
    expect(textOf({ review: round({ state: "changes_requested", decidedByName: "Sam" }), hasDraft: false })).toBeNull();
    // A fresh draft over a sent-back round whose draft ended (published or discarded) carries no old chip.
    expect(textOf({ review: round({ state: "changes_requested", decidedByName: "Sam", draftEnded: true }), hasDraft: true })).toBeNull();
  });
});
