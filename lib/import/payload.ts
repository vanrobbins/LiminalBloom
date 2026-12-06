// What the browser sends the server (0.8.6 spec §4.4): the Ready rows as mapped cell text, never ids
// it resolved. Strict, so an extra key (a category id, a "ready" flag) is refused, not ignored.

import { z } from "zod";

import type { SheetTable } from "@/lib/sheet/csv";

import type { ImportCells } from "./check";
import { IMPORT_FIELDS, type ImportMapping } from "./fields";
import { MAX_CELL_CHARS, MAX_IMPORT_ROWS } from "./limits";

/** Text a jsonb column can hold: no NUL and no unpaired surrogate (a UTF-16 file read as UTF-8 is full of them). */
export function cleanCell(value: string): string {
  return value.replace(/\u0000/g, "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

const cell = z.string().max(MAX_CELL_CHARS).transform(cleanCell);

export const importPayload = z
  .array(
    z.strictObject({
      row: z.int().min(2).max(1_048_576),
      name: cell, styleNumber: cell, brand: cell, category: cell, color: cell, price: cell,
    }),
  )
  .min(1)
  .max(MAX_IMPORT_ROWS)
  .refine((rows) => new Set(rows.map((r) => r.row)).size === rows.length, "Rows must be unique.");

/** The file's data rows as mapped cell text. Row = the spreadsheet's own row number (table.rowNumbers, else index + 2); "one category for every row" fills each row's category with its name. */
export function cellsFromTable(table: SheetTable, mapping: ImportMapping, everyRowCategory: string | null): ImportCells[] {
  return table.rows.map((row, i) => {
    const at = (field: (typeof IMPORT_FIELDS)[number]) => (mapping[field] === null ? "" : cleanCell(row[mapping[field] as number] ?? "").slice(0, MAX_CELL_CHARS));
    return {
      row: table.rowNumbers?.[i] ?? i + 2, name: at("name"), styleNumber: at("styleNumber"), brand: at("brand"),
      category: everyRowCategory ?? at("category"), color: at("color"), price: at("price"),
    };
  });
}
