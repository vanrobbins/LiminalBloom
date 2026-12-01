// CSV reading for the weekly stock log. Runs in the browser; no server imports.

import { MAX_DATA_ROWS, MAX_FILE_BYTES } from "./limits";
import { STOCK_TEXT } from "./text";

/** A file's header row and its data rows, every cell as trimmed text. */
export type StockTable = { header: string[]; rows: string[][] };
export type TableResult = { ok: true; table: StockTable } | { ok: false; message: string };

/** The refusal for a file over the size cap, or null. */
export function fileSizeRefusal(bytes: number): string | null {
  return bytes > MAX_FILE_BYTES ? STOCK_TEXT.fileTooBig : null;
}

function pickDelimiter(text: string): string {
  // Count candidates in the first line outside quotes.
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  let best = ",";
  for (const d of [";", "\t"]) if (counts[d] > counts[best]) best = d;
  return best;
}

/** Splits CSV text into rows of cells: quotes, "" escapes, CRLF or LF, BOM, `,` / `;` / tab. */
export function splitCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delimiter = pickDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Rows of cells (from CSV or .xlsx) to a table: trims, drops blank rows, first row is the header, applies the row cap. */
export function toStockTable(raw: string[][]): TableResult {
  const rows = raw.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
  if (rows.length < 2) return { ok: false, message: STOCK_TEXT.noRows };
  if (rows.length - 1 > MAX_DATA_ROWS) return { ok: false, message: STOCK_TEXT.tooManyRows };
  return { ok: true, table: { header: rows[0], rows: rows.slice(1) } };
}

/** CSV text (and its size in bytes) to a table, or the refusal to show. */
export function parseStockCsv(text: string, bytes: number = new TextEncoder().encode(text).length): TableResult {
  const refusal = fileSizeRefusal(bytes);
  if (refusal) return { ok: false, message: refusal };
  return toStockTable(splitCsv(text));
}
