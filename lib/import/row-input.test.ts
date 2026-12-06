import { describe, expect, it } from "vitest";

import { fieldErrors, importRowInput, productInput } from "@/lib/products/schemas";

import { cellsFromTable, importPayload } from "./payload";
import { NO_MAPPING } from "./fields";

describe("importRowInput", () => {
  it("gives the form's own message for each shared field", () => {
    const bad = { name: "", styleNumber: "x".repeat(41), brand: "x".repeat(61), color: "", price: "abc" };
    const form = productInput.safeParse({ ...bad, categoryId: "c", sizeRange: null, status: "in_stock", overrides: { side_hung: null, face_out: null, folded: null } });
    const row = importRowInput.safeParse({ ...bad, category: "Tops" });
    expect(form.success || row.success).toBe(false);
    const f = fieldErrors(form.error!);
    const r = fieldErrors(row.error!);
    for (const key of ["name", "styleNumber", "brand", "color", "price"]) expect(r[key]).toBe(f[key]);
  });
  it("needs a category of 60 characters or fewer", () => {
    expect(fieldErrors(importRowInput.safeParse({ name: "a", color: "b", category: " " }).error!).category).toBe("Enter a category.");
    expect(fieldErrors(importRowInput.safeParse({ name: "a", color: "b", category: "x".repeat(61) }).error!).category).toBe("Keep a category under 60 characters.");
  });
});

describe("importPayload", () => {
  const row = { row: 2, name: "a", styleNumber: "", brand: "", category: "Tops", color: "b", price: "" };
  it("accepts good rows and refuses extras, empties, repeats and long cells", () => {
    expect(importPayload.safeParse([row]).success).toBe(true);
    expect(importPayload.safeParse([{ ...row, categoryId: "x" }]).success).toBe(false);
    expect(importPayload.safeParse([]).success).toBe(false);
    expect(importPayload.safeParse([row, row]).success).toBe(false);
    expect(importPayload.safeParse([{ ...row, name: "x".repeat(201) }]).success).toBe(false);
    expect(importPayload.safeParse([{ ...row, row: 1 }]).success).toBe(false);
    expect(importPayload.safeParse(Array.from({ length: 2001 }, (_, i) => ({ ...row, row: i + 2 }))).success).toBe(false);
  });
});

describe("cellsFromTable", () => {
  it("numbers rows from 2, blanks skipped fields and fills the every-row category", () => {
    const table = { header: ["N", "C"], rows: [["Tee", "Navy"]] };
    expect(cellsFromTable(table, { ...NO_MAPPING, name: 0, color: 1 }, "Tops")).toEqual([
      { row: 2, name: "Tee", styleNumber: "", brand: "", category: "Tops", color: "Navy", price: "" },
    ]);
  });
  it("uses the spreadsheet's own row numbers past a blank row", () => {
    const table = { header: ["N", "C"], rows: [["Tee", "Navy"], ["Cap", "Red"]], rowNumbers: [2, 4] };
    expect(cellsFromTable(table, { ...NO_MAPPING, name: 0, color: 1 }, "Tops").map((c) => c.row)).toEqual([2, 4]);
  });
  it("strips NUL and lone surrogates from cells", () => {
    const table = { header: ["N"], rows: [["T\u0000e\uD800e"]] };
    expect(cellsFromTable(table, { ...NO_MAPPING, name: 0 }, "Tops")[0].name).toBe("Tee");
    const parsed = importPayload.safeParse([{ row: 2, name: "a\u0000b", styleNumber: "", brand: "", category: "T", color: "c", price: "" }]);
    expect(parsed.success && parsed.data[0].name).toBe("ab");
  });
});
