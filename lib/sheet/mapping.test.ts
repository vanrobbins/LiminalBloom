import { describe, expect, it } from "vitest";

import { looksNumeric, norm, sampleColumn, setColumn } from "./mapping";

describe("sheet mapping helpers", () => {
  it("normalises header text", () => expect(norm("  Style   NUMBER ")).toBe("style number"));
  it("reads a column's samples and whole-number look", () => {
    const rows = [["a", "1"], ["b", ""], ["c", "2,000"]];
    expect(sampleColumn(rows, 1)).toEqual(["1", "2,000"]);
    expect(looksNumeric(rows, 1)).toBe(true);
    expect(looksNumeric(rows, 0)).toBe(false);
  });
  it("moves a column off any other field", () => {
    expect(setColumn<"a" | "b" | "c">({ a: 0, b: 1, c: null }, "c", 1)).toEqual({ a: 0, b: null, c: 1 });
    expect(setColumn<"a" | "b">({ a: 0, b: 1 }, "a", null)).toEqual({ a: null, b: 1 });
  });
});
