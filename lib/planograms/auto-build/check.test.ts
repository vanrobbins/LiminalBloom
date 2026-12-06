import { describe, expect, it } from "vitest";

import type { Neighbour } from "../rules";
import type { PlanogramFace, ProductFit } from "../types";
import { checkProposal, NOT_PLACED, presentationOn, recheckPlacements, SPOT_TAKEN, type CheckInput } from "./check";
import type { ParsedItem } from "./parse";

const face = (over: Partial<PlanogramFace> = {}): PlanogramFace => ({ faceId: "F1", fixtureId: "fx", fixtureName: "Table", fixtureType: "wall_bay", side: "front", setSide: null, label: "Front", columns: 12, rows: 6, ...over });
const fit = (id: string, name: string, over: Partial<ProductFit["footprints"]> = {}): ProductFit => ({
  id,
  name,
  styleNumber: null,
  footprints: { side_hung: { columns: 2, rows: 3 }, face_out: { columns: 3, rows: 3 }, folded: { columns: 2, rows: 2 }, ...over },
});
const item = (p: string, col: number, row: number, over: Partial<ParsedItem> = {}): ParsedItem => ({ p, f: "f1", presentation: "folded", col, row, pieces: 1, ...over });
const input = (items: ParsedItem[], over: Partial<CheckInput> = {}): CheckInput => ({
  items,
  faceByRef: new Map([["f1", "F1"]]),
  productByRef: new Map([["p1", "A"], ["p2", "B"], ["p3", "C"]]),
  faces: [face()],
  faceIds: ["F1"],
  kept: [],
  fits: new Map([["A", fit("A", "Alpha")], ["B", fit("B", "Beta")], ["C", fit("C", "Gamma")]]),
  productIds: ["A", "B", "C"],
  ...over,
});

describe("checkProposal", () => {
  it("accepts placements with spans from the footprint, not the model", () => {
    const wide = { ...item("p1", 0, 0), colSpan: 9, rowSpan: 9 } as ParsedItem;
    const out = checkProposal(input([wide]));
    expect(out.placements).toEqual([{ key: "proposed-0", productId: "A", faceId: "F1", presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1 }]);
  });
  it("counts unknown refs, unpicked products and unpicked faces as unmatched", () => {
    const out = checkProposal(input([item("p9", 0, 0), item("p3", 0, 0, { f: "f7" }), { ...item("p1", 4, 0), f: "f2" }], { faceByRef: new Map([["f1", "F1"], ["f2", "F2"]]), faces: [face(), face({ faceId: "F2" })], productIds: ["A", "B"] }));
    expect(out.unmatched).toBe(3);
    expect(out.placements).toEqual([]);
  });
  it("adds the parser's unmatched count", () => {
    expect(checkProposal(input([], { unmatched: 2 })).unmatched).toBe(2);
  });
  it("coerces folded to side-hung on a frame rack (one row) and hanging to folded on a table", () => {
    expect(presentationOn(face({ fixtureType: "frame_rack" }), "folded")).toBe("side_hung");
    expect(presentationOn(face({ fixtureType: "table" }), "face_out")).toBe("folded");
    const rack = checkProposal(input([item("p1", 0, 0)], { faces: [face({ fixtureType: "frame_rack", rows: 1 })] }));
    expect(rack.placements[0]).toMatchObject({ presentation: "side_hung", colSpan: 2, rowSpan: 1 });
    const table = checkProposal(input([item("p1", 0, 0, { presentation: "face_out" })], { faces: [face({ fixtureType: "table" })] }));
    expect(table.placements[0]).toMatchObject({ presentation: "folded", colSpan: 2, rowSpan: 2 });
  });
  it("leaves out what runs off the edge, in the rules' words", () => {
    const out = checkProposal(input([item("p1", 11, 0)]));
    expect(out.placements).toEqual([]);
    expect(out.leftOut[0]).toEqual({ productId: "A", name: "Alpha", faceLabel: "Front", reason: "Off the edge of the face" });
  });
  it("leaves out what overlaps a kept placement, naming it", () => {
    const kept: Neighbour[] = [{ id: "k", faceId: "F1", productName: "Oxford", col: 0, row: 0, colSpan: 4, rowSpan: 4 }];
    expect(checkProposal(input([item("p1", 2, 2)], { kept })).leftOut[0].reason).toBe("Blocked by Oxford");
  });
  it("lets the first win when two proposals overlap", () => {
    const out = checkProposal(input([item("p1", 0, 0), item("p2", 1, 1)]));
    expect(out.placements.map((p) => p.productId)).toEqual(["A"]);
    expect(out.leftOut.find((l) => l.productId === "B")?.reason).toBe("Blocked by Alpha");
  });
  it("refuses face-out over face-out: Auto-Build never layers", () => {
    const out = checkProposal(input([item("p1", 0, 0, { presentation: "face_out" }), item("p2", 1, 0, { presentation: "face_out" })]));
    expect(out.placements.map((p) => p.productId)).toEqual(["A"]);
    expect(out.leftOut.find((l) => l.productId === "B")?.reason).toBe("Blocked by Alpha");
    const keptOut: Neighbour[] = [{ id: "k", faceId: "F1", productName: "Old", presentation: "face_out", col: 0, row: 0, colSpan: 3, rowSpan: 3 }];
    expect(checkProposal(input([item("p1", 1, 0, { presentation: "face_out" })], { kept: keptOut })).placements).toEqual([]);
  });
  it("lists picked products never placed once each, with one reason", () => {
    const out = checkProposal(input([item("p1", 11, 0), item("p1", 20, 0), item("p2", 0, 0)]));
    expect(out.leftOut).toEqual([
      { productId: "A", name: "Alpha", faceLabel: "Front", reason: "Off the edge of the face" },
      { productId: "C", name: "Gamma", faceLabel: null, reason: NOT_PLACED },
    ]);
  });
  it("drops a left-out entry for a product that was placed another time", () => {
    const out = checkProposal(input([item("p1", 11, 0), item("p1", 0, 0)]));
    expect(out.leftOut.map((l) => l.productId)).toEqual(["B", "C"]);
  });
  it("puts a product on the face more than once when each copy fits", () => {
    expect(checkProposal(input([item("p1", 0, 0), item("p1", 4, 0)])).placements).toHaveLength(2);
  });
  it("makes only depth-0 rows (no depth field at all)", () => {
    expect(checkProposal(input([item("p1", 0, 0)])).placements[0]).not.toHaveProperty("depth");
  });
});

describe("recheckPlacements", () => {
  const row = (key: string, productId: string, col: number) => ({ key, productId, faceId: "F1", presentation: "folded" as const, col, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1 });
  it("reads a clash with a tile that arrived since as Spot taken since, and keeps the rest", () => {
    const kept: Neighbour[] = [{ id: "peer", faceId: "F1", productName: "Peer", col: 2, row: 0, colSpan: 2, rowSpan: 2 }];
    const out = recheckPlacements([row("a", "A", 0), row("b", "B", 3)], kept, [face()], () => "x");
    expect(out.accepted.map((r) => r.key)).toEqual(["a"]);
    expect(out.refused).toEqual([{ placement: expect.objectContaining({ key: "b" }), reason: SPOT_TAKEN }]);
  });
});
