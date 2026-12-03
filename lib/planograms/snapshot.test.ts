import { describe, expect, it } from "vitest";

import { buildSnapshot, parseSnapshot } from "./snapshot";
import type { PlacementView, PlanogramFace } from "./types";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const faces: PlanogramFace[] = [
  { faceId: id(1), fixtureId: id(9), fixtureName: "4-way Rack 2", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 6, rows: 4 },
  { faceId: id(2), fixtureId: id(9), fixtureName: "4-way Rack 2", fixtureType: "rack", side: "back", setSide: null, label: "Back", columns: 6, rows: 4 },
];
const view = (over: Partial<PlacementView>): PlacementView => ({
  depth: 0,
  id: id(5), faceId: id(1), productId: id(7), productName: "Crew Sock", styleNumber: "CS-1", presentation: "side_hung", imageKey: null, categoryName: "Denim", col: 0, row: 0, colSpan: 1, rowSpan: 3, pieceCount: 6, version: 1, ...over,
});

describe("snapshot", () => {
  it("copies names, sorts by face then position, and round-trips", () => {
    const snapshot = buildSnapshot([view({ faceId: id(2) }), view({ col: 3 }), view({})], faces);
    expect(snapshot.map((e) => [e.faceLabel, e.col])).toEqual([["Front", 0], ["Front", 3], ["Back", 0]]);
    expect(snapshot[0]).toMatchObject({ fixtureName: "4-way Rack 2", productName: "Crew Sock", styleNumber: "CS-1", side: "front", pieceCount: 6 });
    expect(parseSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  it("keeps each layer's depth, and reads an old version with none", () => {
    const snapshot = buildSnapshot([view({}), view({ id: id(6), depth: 1 })], faces);
    expect(snapshot.map((e) => e.depth).sort()).toEqual([0, 1]);
    const old = { ...snapshot[0] };
    delete old.depth;
    expect(parseSnapshot([old])[0].depth).toBeUndefined();
    expect(() => parseSnapshot([{ ...snapshot[0], depth: 99 }])).toThrow();
  });

  it("restores an old snapshot: overlapping hung becomes face-out, lone hung side-hung, folded stays", () => {
    const [base] = buildSnapshot([view({})], faces);
    const old = (over: object) => ({ ...base, presentation: "hung", ...over });
    const restored = parseSnapshot([
      old({ productId: id(1), col: 0, colSpan: 2 }),
      old({ productId: id(2), col: 1, colSpan: 2, depth: 1 }),
      old({ productId: id(3), col: 5, colSpan: 1 }),
      old({ productId: id(4), faceId: id(2), col: 0, colSpan: 2 }),
      old({ productId: id(5), presentation: "folded", col: 0, row: 3, rowSpan: 1 }),
    ]);
    expect(restored.map((e) => e.presentation)).toEqual(["face_out", "face_out", "side_hung", "side_hung", "folded"]);
  });

  it("reads a table's non-folded entry as folded, and leaves a rack's alone", () => {
    const [base] = buildSnapshot([view({})], faces);
    const entries = [{ ...base, presentation: "side_hung" }, { ...base, faceId: id(2), presentation: "face_out" }, { ...base, presentation: "hung", col: 4 }];
    expect(parseSnapshot(entries, new Set([id(1)])).map((e) => e.presentation)).toEqual(["folded", "face_out", "folded"]);
    expect(parseSnapshot(entries).map((e) => e.presentation)).toEqual(["side_hung", "face_out", "side_hung"]);
  });

  it("refuses a placement on a face outside the planogram", () => {
    expect(() => buildSnapshot([view({ faceId: id(3) })], faces)).toThrow();
  });

  it("rejects malformed history", () => {
    expect(() => parseSnapshot([{ faceId: "x" }])).toThrow();
    expect(() => parseSnapshot({})).toThrow();
    expect(() => parseSnapshot([{ ...buildSnapshot([view({})], faces)[0], col: 48 }])).toThrow();
  });
});
