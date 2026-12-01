import { describe, expect, it } from "vitest";

import { guessColumns, mappingToSaved, setColumn, validateMapping } from "./columns";
import type { StockTable } from "./csv";
import { STOCK_TEXT } from "./text";

const table = (header: string[], rows: string[][] = [["A1", "5", "2"]]): StockTable => ({ header, rows });

describe("guessColumns", () => {
  it("reads style, on hand and sold from headers", () => {
    expect(guessColumns(table(["Style Number", "Product", "On Hand", "Units Sold"], [["A", "Tee", "4", "1"]]))).toEqual({ product: 0, onHand: 2, sold: 3 });
  });
  it("prefers a style/sku column over a name column", () => {
    expect(guessColumns(table(["Name", "SKU", "Qty"])).product).toBe(1);
  });
  it("falls back to a name column", () => {
    expect(guessColumns(table(["Description", "Stock"]))).toMatchObject({ product: 0, onHand: 1 });
  });
  it("never reads 'Qty sold' as on hand", () => {
    expect(guessColumns(table(["Item", "Qty sold", "Quantity"]))).toEqual({ product: 0, sold: 1, onHand: 2 });
  });
  it("guesses from sample values when headers say nothing", () => {
    expect(guessColumns(table(["Col A", "Col B"], [["Linen tee", "12"], ["Wool coat", "3"]]))).toEqual({ product: 0, onHand: 1, sold: null });
  });
  it("last week's mapping wins when its headers are still there", () => {
    const t = table(["Style Number", "Product", "Qty", "Sold"]);
    const saved = { product: "Product", onHand: null, sold: "sold" };
    expect(guessColumns(t, saved)).toEqual({ product: 1, onHand: null, sold: 3 });
  });
  it("ignores last week's mapping when a header is gone", () => {
    const t = table(["Style", "On hand"]);
    expect(guessColumns(t, { product: "Style", onHand: "Gone", sold: null })).toEqual({ product: 0, onHand: 1, sold: null });
  });
});

describe("mapping edits", () => {
  it("re-points a field and skips the other field that held the column", () => {
    expect(setColumn({ product: 0, onHand: 1, sold: null }, "sold", 1)).toEqual({ product: 0, onHand: null, sold: 1 });
    expect(setColumn({ product: 0, onHand: 1, sold: 2 }, "sold", null).sold).toBeNull();
  });
  it("saves the mapping as header names", () => {
    expect(mappingToSaved(table(["S", "Q"]), { product: 0, onHand: 1, sold: null })).toEqual({ product: "S", onHand: "Q", sold: null });
  });
  it("needs a product and at least one of on hand / sold", () => {
    expect(validateMapping({ product: null, onHand: 1, sold: null })).toBe(STOCK_TEXT.needProduct);
    expect(validateMapping({ product: 0, onHand: null, sold: null })).toBe(STOCK_TEXT.needQuantity);
    expect(validateMapping({ product: 0, onHand: null, sold: 2 })).toBeNull();
  });
});
