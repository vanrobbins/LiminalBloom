// .xlsx and .csv file reading shared by the stock log and the product import.
// read-excel-file is only ever loaded here, by dynamic import(), from an upload code path,
// so it stays out of every other bundle (plan S0 finding 3c).

import { parseCsv, sizeRefusal, toTable, type SheetOptions, type SheetResult } from "./csv";

type SheetCell = string | number | boolean | Date | null | undefined;

/** One cell as text. A number with more than 2 decimals (a computed 29.990000000000002) is rounded to 2; text cells stay as they are. */
export function cellText(cell: SheetCell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === "boolean") return cell ? "TRUE" : "FALSE";
  if (typeof cell === "number" && Number.isFinite(cell) && !Number.isInteger(cell)) return String(Math.round(cell * 100) / 100);
  return String(cell);
}

/** The first sheet of an .xlsx as rows of text (numbers as digits, dates as YYYY-MM-DD). */
export async function readXlsxRows(file: Blob): Promise<string[][]> {
  const { readSheet } = await import("read-excel-file/browser");
  const rows = (await readSheet(file)) as SheetCell[][];
  return rows.map((r) => r.map(cellText));
}

/** A chosen .csv or .xlsx file to a table, or the refusal to show. Size is checked before anything is read. */
export async function readSheetFile(file: File, options: SheetOptions): Promise<SheetResult> {
  const refusal = sizeRefusal(file.size, options);
  if (refusal) return { ok: false, message: refusal };
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".csv")) {
      const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
      if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) return { ok: false, message: options.text.unreadable };
    }
    if (name.endsWith(".csv")) return parseCsv(await file.text(), options, file.size);
    if (name.endsWith(".xlsx")) return toTable(await readXlsxRows(file), options);
  } catch {
    return { ok: false, message: options.text.unreadable };
  }
  return { ok: false, message: options.text.wrongType };
}
