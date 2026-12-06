import { describe, expect, it } from "vitest";

import { acceptInput, autoBuildInput, undoInput } from "./input";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("autoBuildInput", () => {
  const base = { faceIds: [id(1)], productIds: [id(2)], mode: "fill", guidance: "  Light to dark  " };
  it("refuses a fractional depth in an Undo row", () => {
    expect(undoInput.safeParse({ version: 3, added: [], removed: [{ productId: id(2), faceId: id(1), presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1, depth: 0.5 }] }).success).toBe(false);
  });
  it("trims guidance and removes repeated ids", () => {
    const out = autoBuildInput.parse({ ...base, faceIds: [id(1), id(1)], productIds: [id(2), id(3), id(2)] });
    expect(out.faceIds).toEqual([id(1)]);
    expect(out.productIds).toEqual([id(2), id(3)]);
    expect(out.guidance).toBe("Light to dark");
  });
  it("refuses none picked, more than 40 products, 13 faces, long guidance and a bad way", () => {
    expect(autoBuildInput.safeParse({ ...base, productIds: [] }).success).toBe(false);
    expect(autoBuildInput.safeParse({ ...base, productIds: Array.from({ length: 41 }, (_, i) => id(i + 1)) }).success).toBe(false);
    expect(autoBuildInput.safeParse({ ...base, faceIds: Array.from({ length: 13 }, (_, i) => id(i + 1)) }).success).toBe(false);
    expect(autoBuildInput.safeParse({ ...base, guidance: "x".repeat(301) }).success).toBe(false);
    expect(autoBuildInput.safeParse({ ...base, mode: "all" }).success).toBe(false);
    expect(autoBuildInput.safeParse({ ...base, guidance: "" }).success).toBe(true);
  });
});

describe("acceptInput and undoInput", () => {
  const placement = { productId: id(2), faceId: id(1), presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 1 };
  it("needs at least one placement and caps them at 200", () => {
    const body = { mode: "fill", faceIds: [id(1)], baseVersion: null, replaces: [] };
    expect(acceptInput.safeParse({ ...body, placements: [] }).success).toBe(false);
    expect(acceptInput.safeParse({ ...body, placements: [placement] }).success).toBe(true);
    expect(acceptInput.safeParse({ ...body, placements: Array.from({ length: 201 }, () => placement) }).success).toBe(false);
  });
  it("reads an undo token with rows put back", () => {
    expect(undoInput.safeParse({ version: 3, added: [id(5)], removed: [{ ...placement, depth: 0 }] }).success).toBe(true);
    expect(undoInput.safeParse({ version: 0, added: [], removed: [] }).success).toBe(false);
  });
});
