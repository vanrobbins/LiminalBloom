import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { guessColumns, type ColumnMapping } from "./columns";
import { parseStockCsv } from "./csv";
import { colorwayTotals, matchRows, type CatalogProduct } from "./match";

const catalog: CatalogProduct[] = [
  { id: "tee", name: "Linen tee", styleNumber: "4471", carried: true, sizes: [] },
  { id: "tee2", name: "Cotton tee", styleNumber: "4472", carried: true, sizes: [] },
  { id: "off", name: "Wool coat", styleNumber: "9001", carried: false, sizes: [] },
  {
    id: "pant",
    name: "Navy linen pant",
    styleNumber: "5500",
    carried: true,
    sizes: [
      { id: "p30", sku: "5500-30" },
      { id: "p32", sku: "5500-32" },
    ],
  },
  { id: "d1", name: "Denim jacket", styleNumber: "6001", carried: true, sizes: [] },
  { id: "d2", name: "denim Jacket", styleNumber: "6002", carried: true, sizes: [] },
  { id: "s1", name: "Scarf", styleNumber: null, carried: true, sizes: [] },
];

const map: ColumnMapping = { product: 0, onHand: 1, sold: 2 };
const run = (rows: string[][], mapping = map) => matchRows({ header: ["p", "oh", "sold"], rows }, mapping, catalog);

describe("matchRows", () => {
  it("matches a style number, ignoring case and spaces", () => {
    const r = run([[" 4471 ", "12", "3"]]);
    expect(r.lines).toEqual([{ productId: "tee", sizeId: null, onHand: 12, sold: 3, row: 2, duplicate: false }]);
  });
  it("matches a size SKU to that size", () => {
    expect(run([["5500-30", "4", ""]]).lines[0]).toMatchObject({ productId: "pant", sizeId: "p30", onHand: 4, sold: null });
  });
  it("matches size SKU before colorway style", () => {
    const tricky: CatalogProduct[] = [
      { id: "a", name: "A", styleNumber: "X1", carried: true, sizes: [] },
      { id: "b", name: "B", styleNumber: "B1", carried: true, sizes: [{ id: "bs", sku: "x1" }] },
    ];
    const r = matchRows({ header: ["p", "q"], rows: [["X1", "2"]] }, { product: 0, onHand: 1, sold: null }, tricky);
    expect(r.lines[0]).toMatchObject({ productId: "b", sizeId: "bs" });
  });
  it("matches an exact name when only one product has it", () => {
    expect(run([["scarf", "1", ""]]).lines[0].productId).toBe("s1");
  });
  it("matches a style before a name", () => {
    const c: CatalogProduct[] = [
      { id: "a", name: "Tote", styleNumber: "T1", carried: true, sizes: [] },
      { id: "b", name: "T1", styleNumber: "T2", carried: true, sizes: [] },
    ];
    expect(matchRows({ header: ["p", "q"], rows: [["T1", "2"]] }, { product: 0, onHand: 1, sold: null }, c).lines[0].productId).toBe("a");
  });
  it("skips an unknown style", () => {
    expect(run([["4471x", "1", ""]]).skipped).toEqual([{ row: 2, value: "4471x", reason: "No product with style 4471x" }]);
  });
  it("skips a product the store doesn't carry", () => {
    expect(run([["9001", "1", ""]]).skipped[0].reason).toBe("Not carried here: 9001");
  });
  it("skips two products with the same name", () => {
    expect(run([["Denim jacket", "1", ""]]).skipped[0].reason).toBe("Two products named Denim jacket");
  });
  it("skips a colorway that has sizes, by style or by name", () => {
    expect(run([["5500", "1", ""]]).skipped[0].reason).toBe("Navy linen pant has sizes; use the size SKU");
    expect(run([["navy linen pant", "1", ""]]).skipped[0].reason).toBe("Navy linen pant has sizes; use the size SKU");
  });
  it("skips on hand and sold that aren't whole numbers 0-99999", () => {
    for (const bad of ["-1", "1.5", "abc", "100000", "1e3"]) {
      expect(run([["4471", bad, "1"]]).skipped[0].reason).toBe("On hand isn't a whole number 0–99999");
      expect(run([["4471", "1", bad]]).skipped[0].reason).toBe("Sold isn't a whole number 0–99999");
    }
    expect(run([["4471", "99999", "0"]]).lines).toHaveLength(1);
    expect(run([["4471", "1,204", "12.0"]]).lines[0]).toMatchObject({ onHand: 1204, sold: 12 });
  });
  it("skips blank product cells and rows with no numbers", () => {
    expect(run([["", "1", ""], ["4471", "", ""]]).skipped.map((s) => s.reason)).toEqual(["No style or name on this row", "No on hand or sold number on this row"]);
  });
  it("lets one of on hand / sold be blank", () => {
    expect(run([["4471", "", "5"]]).lines[0]).toMatchObject({ onHand: null, sold: 5 });
  });
  it("ignores a skipped column", () => {
    expect(run([["4471", "9", "bad"]], { product: 0, onHand: 1, sold: null }).lines[0]).toMatchObject({ onHand: 9, sold: null });
  });
  it("last duplicate row wins and is flagged", () => {
    const r = run([["4471", "1", "1"], ["4472", "2", "2"], ["4471", "9", "9"]]);
    expect(r.lines.map((l) => [l.productId, l.onHand, l.duplicate])).toEqual([["tee2", 2, false], ["tee", 9, true]]);
    expect(r.replaced).toEqual([{ row: 2, replacedBy: 4 }]);
    expect(r.totals.products).toBe(2);
  });
  it("sums several sizes of one colorway into the colorway total", () => {
    const r = run([["5500-30", "4", "1"], ["5500-32", "6", ""]]);
    expect(r.lines).toHaveLength(2);
    expect(r.totals).toMatchObject({ products: 1, onHand: 10, sold: 1 });
    expect(colorwayTotals(r.lines).get("pant")).toEqual({ onHand: 10, sold: 1 });
  });
  it("writes the totals line", () => {
    const r = run([["4471", "10", "2"], ["4472", "5", "1"], ["nope", "1", "1"]]);
    expect(r.totalsText).toBe("2 products · 15 on hand · 3 sold · 1 row skipped");
  });
});

describe("e2e fixture", () => {
  it("matches with one unknown and one uncarried product skipped", () => {
    const parsed = parseStockCsv(readFileSync("e2e/fixtures/stock-log.csv", "utf8"));
    if (!parsed.ok) throw new Error(parsed.message);
    const mapping = guessColumns(parsed.table);
    expect(mapping).toEqual({ product: 0, onHand: 2, sold: 3 });
    const demo: CatalogProduct[] = ["LB-T101", "LB-T102", "LB-T110", "LB-D301", "LB-P401", "LB-K210"].map((s) => ({ id: s, name: s, styleNumber: s, carried: true, sizes: [] }));
    demo.push({ id: "polo", name: "Merino Polo", styleNumber: "LB-K250", carried: false, sizes: [] });
    demo.push({ id: "pull", name: "Pull-On Pant", styleNumber: "LB-P410", carried: true, sizes: [{ id: "z30", sku: "LB-P410-30" }, { id: "z32", sku: "LB-P410-32" }] });
    const r = matchRows(parsed.table, mapping, demo);
    expect(r.lines).toHaveLength(8);
    expect(r.lines.filter((l) => l.productId === "pull").map((l) => l.sizeId)).toEqual(["z30", "z32"]);
    expect(r.skipped.map((s) => s.reason)).toEqual(["No product with style LB-X999", "Not carried here: LB-K250"]);
  });
});
