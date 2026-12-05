import { describe, expect, it } from "vitest";

import { checkRows, existingOf, type ImportCells, type ImportExisting } from "./check";
import { MAX_NEW_CATEGORIES } from "./limits";

const cats = [{ id: "c-tops", name: "Tops" }];
const none: ImportExisting = { styles: [], nameColors: [] };
const cells = (over: Partial<ImportCells> = {}): ImportCells => ({
  row: 2, name: "Linen tee", styleNumber: "", brand: "", category: "Tops", color: "Navy", price: "", ...over,
});
const reason = (c: Partial<ImportCells>, existing = none) => checkRows([cells(c)], cats, existing).skipped[0]?.reason;

describe("checkRows", () => {
  it("passes the form's messages through", () => {
    expect(reason({ name: "" })).toBe("Enter a name.");
    expect(reason({ color: " " })).toBe("Enter a color.");
    expect(reason({ brand: "x".repeat(61) })).toBe("Keep a brand under 60 characters.");
    expect(reason({ price: "abc" })).toBe("Enter a price like 48 or 48.50.");
    expect(reason({ price: "100000" })).toBe("Keep the price under $100,000.");
    expect(reason({ category: "" })).toBe("Enter a category.");
  });
  it("makes blank optional fields null and reads a price in cents", () => {
    const { ready } = checkRows([cells({ price: "$1,299", brand: " ", styleNumber: " " })], cats, none);
    expect(ready[0]).toMatchObject({ styleNumber: null, brand: null, priceCents: 129900 });
  });
  it("matches a category by case and trim, else makes one new category per lower-cased name", () => {
    const out = checkRows([cells({ category: " tops " }), cells({ row: 3, name: "A", category: "Hats" }), cells({ row: 4, name: "B", category: "hats" })], cats, none);
    expect(out.ready.map((r) => r.category)).toEqual([{ id: "c-tops" }, { newName: "Hats" }, { newName: "Hats" }]);
    expect(out.newCategories).toEqual(["Hats"]);
  });
  it("refuses new categories past the cap, but not rows using one already counted", () => {
    const rows = Array.from({ length: MAX_NEW_CATEGORIES + 1 }, (_, i) => cells({ row: i + 2, name: `P${i}`, category: `Cat ${i}` }));
    rows.push(cells({ row: 99, name: "again", category: "cat 0" }));
    const out = checkRows(rows, cats, none);
    expect(out.skipped.map((s) => s.row)).toEqual([MAX_NEW_CATEGORIES + 2]);
    expect(out.skipped[0].reason).toMatch(/Too many new categories/);
    expect(out.ready).toHaveLength(MAX_NEW_CATEGORIES + 1);
  });
  it("skips a product already in the catalog by style (any case) or, without a style, by name and color", () => {
    const existing = existingOf([{ styleNumber: "LB-1", name: "Wool coat", color: "Grey" }]);
    expect(reason({ styleNumber: "lb-1" }, existing)).toBe("Already in the catalog (style lb-1)");
    expect(reason({ name: " wool COAT ", color: "grey" }, existing)).toBe("Already in the catalog (wool COAT · grey)");
    // Same name, other color is a new colorway; a style number is never matched by name.
    expect(reason({ name: "Wool coat", color: "Sand" }, existing)).toBeUndefined();
    expect(reason({ name: "Wool coat", color: "Grey", styleNumber: "LB-2" }, existing)).toBeUndefined();
  });
  it("skips a repeat within the file, the first row winning", () => {
    const out = checkRows(
      [cells({ row: 2, styleNumber: "S1" }), cells({ row: 5, name: "Other", styleNumber: "s1" }), cells({ row: 6, name: "Hat" }), cells({ row: 9, name: "hat " })],
      cats, none,
    );
    expect(out.skipped).toEqual([
      { row: 5, name: "Other", reason: "Same style number as row 2" },
      { row: 9, name: "hat", reason: "Same name and color as row 6" },
    ]);
  });
  it("never evaluates a cell", () => {
    const { ready } = checkRows([cells({ name: "=HYPERLINK(\"http://x\")" })], cats, none);
    expect(ready[0].name).toBe("=HYPERLINK(\"http://x\")");
  });
});
