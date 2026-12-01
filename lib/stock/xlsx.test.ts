import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { toStockTable } from "./csv";
import { readStockFile, readXlsxRows } from "./xlsx";

const bytes = readFileSync("e2e/fixtures/stock-log.xlsx");
const asFile = () => new File([bytes], "stock-log.xlsx");

describe("readXlsxRows", () => {
  it("reads the first sheet of a real .xlsx, numbers as digits", async () => {
    const rows = await readXlsxRows(asFile());
    expect(rows[0]).toEqual(["Style Number", "Product", "On Hand", "Units Sold"]);
    expect(rows[1]).toEqual(["LB-T101", "Everyday Crew Tee", "14", "6"]);
    expect(rows).toHaveLength(9);
  });
  it("feeds the same table as the CSV fixture", async () => {
    const result = toStockTable(await readXlsxRows(asFile()));
    expect(result.ok && result.table.rows).toHaveLength(8);
  });
});

describe("readStockFile", () => {
  it("reads .xlsx and .csv by extension and refuses other types", async () => {
    expect((await readStockFile(asFile())).ok).toBe(true);
    expect((await readStockFile(new File(["a,b\n1,2"], "x.CSV"))).ok).toBe(true);
    expect(await readStockFile(new File(["x"], "x.pdf"))).toMatchObject({ ok: false });
  });
  it("reports an unreadable .xlsx instead of throwing", async () => {
    expect(await readStockFile(new File(["not a zip"], "bad.xlsx"))).toMatchObject({ ok: false });
  });
});
