// .xlsx reading for the weekly stock log. read-excel-file is only ever loaded here,
// by dynamic import(), from the upload code path, so it stays out of every other
// bundle (plan S0 finding 3c).

import { fileSizeRefusal, parseStockCsv, toStockTable, type TableResult } from "./csv";
import { STOCK_TEXT } from "./text";

type SheetCell = string | number | boolean | Date | null | undefined;

function cellText(cell: SheetCell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === "boolean") return cell ? "TRUE" : "FALSE";
  return String(cell);
}

/** The first sheet of an .xlsx as rows of text (numbers as digits, dates as YYYY-MM-DD). */
export async function readXlsxRows(file: Blob): Promise<string[][]> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as SheetCell[][];
  return rows.map((r) => r.map(cellText));
}

/** A chosen .csv or .xlsx file to a table, or the refusal to show. Size is checked before anything is read. */
export async function readStockFile(file: File): Promise<TableResult> {
  const refusal = fileSizeRefusal(file.size);
  if (refusal) return { ok: false, message: refusal };
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".csv")) return parseStockCsv(await file.text(), file.size);
    if (name.endsWith(".xlsx")) return toStockTable(await readXlsxRows(file));
  } catch {
    return { ok: false, message: STOCK_TEXT.unreadable };
  }
  return { ok: false, message: STOCK_TEXT.wrongType };
}
