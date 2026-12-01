import { describe, expect, it } from "vitest";

import { fileSizeRefusal, parseStockCsv, splitCsv, toStockTable } from "./csv";
import { STOCK_TEXT } from "./text";

describe("splitCsv", () => {
  it("reads quoted cells with commas, newlines and escaped quotes", () => {
    expect(splitCsv('a,"b, c","say ""hi""","line\nbreak"\n')).toEqual([["a", "b, c", 'say "hi"', "line\nbreak"]]);
  });
  it("strips a BOM", () => {
    expect(splitCsv("﻿style,qty\nA,1")[0]).toEqual(["style", "qty"]);
  });
  it("detects a semicolon delimiter", () => {
    expect(splitCsv("style;qty\nA;1\n")).toEqual([["style", "qty"], ["A", "1"]]);
  });
  it("keeps commas inside quotes from outvoting the delimiter", () => {
    expect(splitCsv('"a,b,c";x\n1;2')[0]).toEqual(["a,b,c", "x"]);
  });
  it("reads CRLF and a missing final newline", () => {
    expect(splitCsv("a,b\r\n1,2\r\n3,4")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
  });
});

describe("toStockTable", () => {
  it("drops blank rows and trims cells", () => {
    const r = parseStockCsv("style,qty\n\n  A , 1 \n,\n\nB,2\n");
    expect(r).toEqual({ ok: true, table: { header: ["style", "qty"], rows: [["A", "1"], ["B", "2"]] } });
  });
  it("refuses a file with no data rows", () => {
    expect(parseStockCsv("style,qty\n\n")).toEqual({ ok: false, message: STOCK_TEXT.noRows });
  });
  it("accepts 5,000 data rows and refuses 5,001", () => {
    const make = (n: number) => [["s", "q"], ...Array.from({ length: n }, (_, i) => [`S${i}`, "1"])];
    expect(toStockTable(make(5000)).ok).toBe(true);
    expect(toStockTable(make(5001))).toEqual({ ok: false, message: STOCK_TEXT.tooManyRows });
  });
  it("refuses a file over 2 MB before reading it", () => {
    expect(fileSizeRefusal(2 * 1024 * 1024)).toBeNull();
    expect(fileSizeRefusal(2 * 1024 * 1024 + 1)).toBe(STOCK_TEXT.fileTooBig);
    expect(parseStockCsv("a,b\n1,2", 3 * 1024 * 1024)).toEqual({ ok: false, message: STOCK_TEXT.fileTooBig });
  });
});
