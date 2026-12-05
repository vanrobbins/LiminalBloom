import { describe, expect, it } from "vitest";

import type { SheetTable } from "@/lib/sheet/csv";

import { guessColumns } from "./guess";

const table = (header: string[], rows: string[][]): SheetTable => ({ header, rows });
const cats = [{ id: "1", name: "Tops" }, { id: "2", name: "Hats" }];

describe("guessColumns", () => {
  it("reads a Shopify-style export", () => {
    const t = table(["Title", "Vendor", "Product Type", "Variant SKU", "Variant Price", "Variant Compare At Price"], [["Linen tee", "Acme", "Tops", "LB-1", "48.00", "60.00"]]);
    expect(guessColumns(t)).toEqual({ name: 0, brand: 1, category: 2, styleNumber: 3, price: 4, color: null });
  });
  it("reads a Square-style export", () => {
    const t = table(["Item Name", "Category", "SKU", "Price"], [["Linen tee", "Tops", "LB-1", "48"]]);
    expect(guessColumns(t)).toEqual({ name: 0, category: 1, styleNumber: 2, price: 3, brand: null, color: null });
  });
  it("reads a Lightspeed-style export", () => {
    const t = table(["Description", "Brand", "Style #", "Color", "Retail"], [["Linen tee", "Acme", "4471", "Navy", "$48.00"]]);
    expect(guessColumns(t)).toEqual({ name: 0, brand: 1, styleNumber: 2, color: 3, price: 4, category: null });
  });
  it("falls back to sample values when headers say nothing", () => {
    const t = table(["A", "B", "C", "D", "E"], [
      ["Linen tee", "Navy", "$48.00", "Tops", "LB-101"],
      ["Wool coat", "Sage green", "$180.00", "Tops", "LB-102"],
      ["Straw hat", "Navy", "$30.50", "Hats", "LB-103"],
    ]);
    expect(guessColumns(t, cats)).toEqual({ name: 0, color: 1, price: 2, category: 3, styleNumber: 4, brand: null });
  });
  it("does not guess a category column that matches no existing category", () => {
    const t = table(["A", "B"], [["Linen tee", "Misc"], ["Wool coat", "Misc"]]);
    expect(guessColumns(t, cats).category).toBeNull();
  });
  it("never forces a guess and never gives a column to two fields", () => {
    const none = guessColumns(table(["1", "2"], [["10", "20"], ["11", "21"]]));
    expect(none).toMatchObject({ name: null, color: null, category: null });
    const dup = guessColumns(table(["Name", "Product Name", "Item"], [["a", "b", "c"]]));
    const used = Object.values(dup).filter((v) => v !== null);
    expect(new Set(used).size).toBe(used.length);
  });
});
