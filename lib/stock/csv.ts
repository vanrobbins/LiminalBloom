// CSV reading for the weekly stock log: the shared reader (lib/sheet) with the log's caps and words.
// Runs in the browser; no server imports.

import { parseCsv, sizeRefusal, splitCsv, toTable, type SheetOptions, type SheetResult, type SheetTable } from "@/lib/sheet/csv";

import { MAX_DATA_ROWS, MAX_FILE_BYTES } from "./limits";
import { STOCK_TEXT } from "./text";

/** A file's header row and its data rows, every cell as trimmed text. */
export type StockTable = SheetTable;
export type TableResult = SheetResult;

export { splitCsv };

/** The shared reader's caps and words for the stock log. */
export const STOCK_SHEET: SheetOptions = { maxBytes: MAX_FILE_BYTES, maxRows: MAX_DATA_ROWS, text: STOCK_TEXT };

/** The refusal for a file over the size cap, or null. */
export function fileSizeRefusal(bytes: number): string | null {
  return sizeRefusal(bytes, STOCK_SHEET);
}

/** Rows of cells (from CSV or .xlsx) to a table: trims, drops blank rows, first row is the header, applies the row cap. */
export function toStockTable(raw: string[][]): TableResult {
  return withoutRowNumbers(toTable(raw, STOCK_SHEET));
}

/** CSV text (and its size in bytes) to a table, or the refusal to show. */
export function parseStockCsv(text: string, bytes?: number): TableResult {
  return withoutRowNumbers(parseCsv(text, STOCK_SHEET, bytes));
}

/** The stock log has no use for the spreadsheet's row numbers (the import does), so its table stays header and rows only. */
function withoutRowNumbers(r: TableResult): TableResult {
  if (!r.ok) return r;
  return { ok: true, table: { header: r.table.header, rows: r.table.rows } };
}
