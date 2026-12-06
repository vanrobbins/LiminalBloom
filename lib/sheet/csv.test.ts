import { describe, expect, it } from "vitest";

import { parseCsv, sizeRefusal, splitCsv, toTable, type SheetOptions } from "./csv";

const options: SheetOptions = {
  maxBytes: 50,
  maxRows: 2,
  text: { fileTooBig: "big", tooManyRows: "many", noRows: "none", unreadable: "bad", wrongType: "type" },
};

describe("shared sheet reading", () => {
  it("splits quotes, BOM and semicolons", () => {
    expect(splitCsv('﻿a;"b;c"\n1;2')).toEqual([["a", "b;c"], ["1", "2"]]);
  });
  it("applies the caller's caps and words", () => {
    expect(sizeRefusal(51, options)).toBe("big");
    expect(sizeRefusal(50, options)).toBeNull();
    expect(toTable([["h"]], options)).toEqual({ ok: false, message: "none" });
    expect(toTable([["h"], ["1"], ["2"], ["3"]], options)).toEqual({ ok: false, message: "many" });
    expect(parseCsv("h\n1\n2", options)).toEqual({ ok: true, table: { header: ["h"], rows: [["1"], ["2"]], rowNumbers: [2, 3] } });
  });
  it("keeps each data row's spreadsheet row number past blank rows", () => {
    const r = toTable([["h"], ["1"], [""], ["2"]], options);
    expect(r.ok && r.table.rowNumbers).toEqual([2, 4]);
  });
  it("keeps a formula cell as plain text", () => {
    const r = parseCsv('name\n"=HYPERLINK(""http://x"")"', options);
    expect(r.ok && r.table.rows[0][0]).toBe('=HYPERLINK("http://x")');
  });
});
