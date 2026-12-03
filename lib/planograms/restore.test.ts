import { describe, expect, it } from "vitest";

import { restoreMessage, restoreRows } from "./restore";
import type { PlanogramFace, ProductFit, SnapshotEntry } from "./types";

const front: PlanogramFace = { faceId: "front", fixtureId: "rack", fixtureName: "Rack", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 4, rows: 4 };
const entry = (over: Partial<SnapshotEntry>): SnapshotEntry => ({
  faceId: "front", faceLabel: "Front", side: "front", fixtureId: "rack", fixtureName: "Rack", productId: "pant",
  productName: "High-Rise Pant", styleNumber: "HRP", presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 8, ...over,
});
const fit = (id: string): ProductFit => ({
  id, name: id, styleNumber: id,
  footprints: { side_hung: { columns: 1, rows: 3 }, face_out: { columns: 1, rows: 3 }, folded: { columns: 2, rows: 2 } },
});

describe("restoreRows", () => {
  it("restores what still fits and counts what doesn't, by reason", () => {
    const { rows, skipped } = restoreRows(
      [
        entry({}),
        entry({ productId: "gone", col: 2 }),
        entry({ faceId: "back", faceLabel: "Back", col: 2 }),
        entry({ productId: "tee", col: 3 }), // off the edge of a 4-wide face
      ],
      [front],
      new Map([["pant", fit("pant")], ["tee", fit("tee")]]),
    );
    expect(rows).toEqual([{ productId: "pant", faceId: "front", presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 8, depth: 0 }]);
    expect(skipped).toEqual({ product: 1, face: 1, fit: 1 });
  });

  // Layered face-out tiles read back from a published table as two folded entries on the same cells (0.7.9.5, Q2).
  it("keeps an overlap for a new draft so Publish waits, but a restore still skips it", () => {
    const table: PlanogramFace = { ...front, fixtureType: "table" };
    const snapshot = [entry({}), entry({ productId: "tee" })];
    const products = new Map([["pant", fit("pant")], ["tee", fit("tee")]]);
    expect(restoreRows(snapshot, [table], products, true).rows.map((r) => r.productId)).toEqual(["pant", "tee"]);
    const restored = restoreRows(snapshot, [table], products);
    expect(restored.rows.map((r) => r.productId)).toEqual(["pant"]);
    expect(restored.skipped.fit).toBe(1);
  });

  // Stack limits are gone (Week 6.5 spec §3.3): the old limit of 8 would have cut this to 8.
  it("keeps a folded count as stored, with no stack limit to clamp it", () => {
    const { rows } = restoreRows([entry({ pieceCount: 20 })], [front], new Map([["pant", fit("pant")]]));
    expect(rows[0].pieceCount).toBe(20);
  });

  it("brings face-out layers back in their order, with their own numbers around anything skipped", () => {
    const hung = { presentation: "face_out" as const, colSpan: 2, rowSpan: 1 };
    const { rows } = restoreRows(
      [entry({ ...hung, depth: 0, productId: "gone" }), entry({ ...hung, depth: 2, productId: "tee" }), entry({ ...hung, depth: 1, col: 1 })],
      [front],
      new Map([["pant", fit("pant")], ["tee", fit("tee")]]),
    );
    expect(rows.map((r) => [r.productId, r.depth])).toEqual([["tee", 2], ["pant", 1]]);
  });

  it("reads a version from before hung layers as front", () => {
    const { rows } = restoreRows([entry({})], [front], new Map([["pant", fit("pant")]]));
    expect(rows[0].depth).toBe(0);
  });
});

describe("restoreMessage", () => {
  it("names the version and each reason", () => {
    expect(restoreMessage(3, { product: 0, face: 0, fit: 0 })).toBe("Restored version 3 as a draft.");
    expect(restoreMessage(3, { product: 2, face: 1, fit: 0 })).toBe(
      "Restored version 3 as a draft. 2 products skipped: no longer in the library. 1 product skipped: its side is no longer on the fixture.",
    );
  });
});
