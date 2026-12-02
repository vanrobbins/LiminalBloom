import { describe, expect, it } from "vitest";

import { priceAverages, type PriceEntry } from "./price-averages";

const at = (faceId: string, productId: string, colSpan = 1, rowSpan = 1): PriceEntry => ({ faceId, productId, colSpan, rowSpan });

describe("priceAverages", () => {
  it("counts a product once for the plain average, however many placements it has", () => {
    // A is $10 twice, B is $40: by products (10 + 40) / 2 = 25; by placements it would be 20.
    const { fixture } = priceAverages([at("f", "A"), at("f", "A"), at("f", "B")], ["f"], { A: 1000, B: 4000 });
    expect(fixture.averageCents).toBe(2500);
    expect(fixture).toMatchObject({ priced: 2, total: 2 });
  });

  it("weights By space by each placement's cells", () => {
    // A 2x2 = 4 cells at $10, B 1x2 = 2 cells at $40: (4000 + 8000) / 6 = $20.00.
    const { fixture } = priceAverages([at("f", "A", 2, 2), at("f", "B", 1, 2)], ["f"], { A: 1000, B: 4000 });
    expect(fixture.bySpaceCents).toBe(2000);
    expect(fixture.averageCents).toBe(2500);
  });

  it("weighs each layered placement on a shared rail by its own cells", () => {
    const { fixture } = priceAverages([at("f", "A", 4, 1), at("f", "B", 4, 1)], ["f"], { A: 1000, B: 3000 });
    expect(fixture.bySpaceCents).toBe(2000);
  });

  it("counts a product once for the fixture, and once for each face it is on", () => {
    const entries = [at("front", "A"), at("back", "A"), at("back", "B")];
    const result = priceAverages(entries, ["front", "back"], { A: 1000, B: 3000 });
    expect(result.fixture).toMatchObject({ averageCents: 2000, priced: 2, total: 2 });
    expect(result.faces.map((f) => [f.faceId, f.averageCents, f.total])).toEqual([["front", 1000, 1], ["back", 2000, 2]]);
  });

  it("leaves an unpriced product out of both averages, never as $0", () => {
    const { fixture } = priceAverages([at("f", "A", 2, 2), at("f", "U", 4, 4)], ["f"], { A: 1000, U: null });
    expect(fixture).toEqual({ averageCents: 1000, bySpaceCents: 1000, priced: 1, total: 2 });
  });

  it("treats a product with no entry in prices (deleted since) as unpriced", () => {
    const { fixture } = priceAverages([at("f", "A"), at("f", "gone")], ["f"], { A: 500 });
    expect(fixture).toMatchObject({ averageCents: 500, priced: 1, total: 2 });
  });

  it("gives null averages when nothing is priced", () => {
    const result = priceAverages([at("f", "U")], ["f", "g"], { U: null });
    expect(result.fixture).toEqual({ averageCents: null, bySpaceCents: null, priced: 0, total: 1 });
    expect(result.faces[1]).toEqual({ faceId: "g", averageCents: null, bySpaceCents: null, priced: 0, total: 0 });
  });

  it("rounds half up to the cent, on exact integers", () => {
    // (1 + 2) / 2 = 1.5 cents -> 2; (1 + 1 + 2) / 3 = 1.33 -> 1; (1 + 2 + 2) / 3 = 1.67 -> 2.
    expect(priceAverages([at("f", "A"), at("f", "B")], ["f"], { A: 1, B: 2 }).fixture.averageCents).toBe(2);
    expect(priceAverages([at("f", "A"), at("f", "B"), at("f", "C")], ["f"], { A: 1, B: 1, C: 2 }).fixture.averageCents).toBe(1);
    expect(priceAverages([at("f", "A"), at("f", "B"), at("f", "C")], ["f"], { A: 1, B: 2, C: 2 }).fixture.averageCents).toBe(2);
    // By space: (1 * 1 + 2 * 1) / 2 = 1.5 -> 2.
    expect(priceAverages([at("f", "A"), at("f", "B")], ["f"], { A: 1, B: 2 }).fixture.bySpaceCents).toBe(2);
  });

  it("stays exact at the largest prices", () => {
    const { fixture } = priceAverages([at("f", "A", 48, 24), at("f", "B", 48, 24)], ["f"], { A: 9_999_999, B: 9_999_998 });
    expect(fixture.averageCents).toBe(9_999_999);
    expect(fixture.bySpaceCents).toBe(9_999_999);
  });

  it("ignores entries on faces outside the scope", () => {
    const { fixture } = priceAverages([at("f", "A"), at("other", "B")], ["f"], { A: 1000, B: 9000 });
    expect(fixture).toMatchObject({ averageCents: 1000, total: 1 });
  });
});
