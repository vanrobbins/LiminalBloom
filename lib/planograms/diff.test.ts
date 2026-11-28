import { describe, expect, it } from "vitest";

import { diffPlacements, goneFaces, sortByFaceOrder, summarizeChanges, type Comparable } from "./diff";
import type { PlanogramFace, SnapshotEntry } from "./types";

const c = (over: Partial<Comparable>): Comparable => ({
  faceId: "front", faceLabel: "Front", productId: "pant", productName: "High-Rise Pant", presentation: "folded",
  col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 4, ...over,
});

describe("diffPlacements", () => {
  it("finds added, removed, moved and count changes, grouped by face", () => {
    const before = [c({}), c({ productId: "tee", productName: "Pocket Tee", col: 2 }), c({ faceId: "back", faceLabel: "Back", productId: "sock" })];
    const after = [c({ row: 2 }), c({ productId: "tee", productName: "Pocket Tee", col: 2, pieceCount: 6 }), c({ productId: "cap", col: 4 })];
    const changes = diffPlacements(before, after);
    expect(changes.map((f) => [f.label, f.added.length, f.removed.length, f.moved.length, f.recounted.length])).toEqual([
      ["Front", 1, 0, 1, 1],
      ["Back", 0, 1, 0, 0],
    ]);
    expect(summarizeChanges(changes)).toBe("Front: 1 added, 1 moved, 1 count changed · Back: 1 removed");
  });

  it("pairs unmoved twins first, so one moving doesn't make both look moved", () => {
    const before = [c({}), c({ col: 4 })];
    const after = [c({ col: 4 }), c({ row: 2 })];
    expect(diffPlacements(before, after)[0].moved).toHaveLength(1);
  });

  it("counts a new place front to back as a move; an old version with no depth reads as front", () => {
    const hung = { presentation: "side_hung" as const };
    expect(diffPlacements([c({ ...hung, depth: 0 })], [c({ ...hung, depth: 1 })])[0].moved).toHaveLength(1);
    expect(diffPlacements([c(hung)], [c({ ...hung, depth: 0 })])).toEqual([]);
  });

  it("a shared rail where the front tile went reports only that tile: the others keep their stable depths, gaps and all", () => {
    const hung = { presentation: "side_hung" as const, colSpan: 3, rowSpan: 1 };
    const rail = (front: boolean) => [
      ...(front ? [c({ ...hung, productId: "a", depth: 0 })] : []),
      c({ ...hung, productId: "b", col: 0, depth: 2 }),
      c({ ...hung, productId: "d", col: 1, depth: 5 }),
    ];
    const changes = diffPlacements(rail(true), rail(false));
    expect(changes.map((f) => [f.added.length, f.removed.length, f.moved.length, f.recounted.length])).toEqual([[0, 1, 0, 0]]);
    // Trash it and Undo it: every number is where it was, so nothing at all is reported.
    expect(diffPlacements(rail(true), rail(true))).toEqual([]);
  });

  it("says when nothing changed", () => {
    expect(diffPlacements([c({})], [c({})])).toEqual([]);
    expect(summarizeChanges([])).toBe("No changes");
  });
});

describe("goneFaces", () => {
  it("names faces of a version that the fixture no longer has", () => {
    const entry = { ...c({ faceId: "back", faceLabel: "Back" }), side: "back", fixtureId: "rack", fixtureName: "Rack", styleNumber: "S" } as SnapshotEntry;
    const faces = [{ faceId: "front" }] as PlanogramFace[];
    expect(goneFaces([entry, entry, entry], faces)).toEqual([{ label: "Back", count: 3 }]);
  });
});

describe("sortByFaceOrder", () => {
  it("orders faces by the given list, unknown faces last, without mutating", () => {
    const face = (faceId: string) => ({ faceId, label: faceId, added: [], removed: [], moved: [], recounted: [] });
    const input = [face("x"), face("back"), face("y"), face("front")];
    expect(sortByFaceOrder(input, ["front", "back"]).map((f) => f.faceId)).toEqual(["front", "back", "x", "y"]);
    expect(input.map((f) => f.faceId)).toEqual(["x", "back", "y", "front"]);
  });
});
