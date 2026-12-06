// .xlsx reading for the weekly stock log: the shared reader (lib/sheet/read) with the log's caps and words.
// read-excel-file stays behind that file's dynamic import.

import { readSheetFile, readXlsxRows } from "@/lib/sheet/read";

import { STOCK_SHEET, type TableResult } from "./csv";

export { readXlsxRows };

/** A chosen .csv or .xlsx file to a table, or the refusal to show. Size is checked before anything is read. */
export function readStockFile(file: File): Promise<TableResult> {
  return readSheetFile(file, STOCK_SHEET);
}
