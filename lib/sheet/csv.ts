// CSV and table reading shared by the stock log and the product import. Runs in the
// browser; no server imports. Caps and words come from the caller.

/** A file's header row and its data rows, every cell as trimmed text. */
export type SheetTable = {
  header: string[];
  rows: string[][];
  /** The spreadsheet's own row number (header = 1) for each data row, kept when blank rows were dropped. */
  rowNumbers?: number[];
};
export type SheetResult = { ok: true; table: SheetTable } | { ok: false; message: string };

/** What a caller says when it reads: the size and row caps, and the words for each refusal. */
export type SheetOptions = {
  maxBytes: number;
  maxRows: number;
  text: { fileTooBig: string; tooManyRows: string; noRows: string; unreadable: string; wrongType: string };
};

/** The refusal for a file over the size cap, or null. */
export function sizeRefusal(bytes: number, { maxBytes, text }: Pick<SheetOptions, "maxBytes" | "text">): string | null {
  return bytes > maxBytes ? text.fileTooBig : null;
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

/** Rows of cells (from CSV or .xlsx) to a table: trims, drops blank rows (keeping each row's number), first row is the header, applies the row cap. Cells are text, never evaluated. */
export function toTable(raw: string[][], { maxRows, text }: Pick<SheetOptions, "maxRows" | "text">): SheetResult {
  const rows: string[][] = [];
  const numbers: number[] = [];
  raw.forEach((r, i) => {
    const trimmed = r.map((c) => c.trim());
    if (!trimmed.some((c) => c !== "")) return;
    rows.push(trimmed);
    numbers.push(i + 1);
  });
  if (rows.length < 2) return { ok: false, message: text.noRows };
  if (rows.length - 1 > maxRows) return { ok: false, message: text.tooManyRows };
  return { ok: true, table: { header: rows[0], rows: rows.slice(1), rowNumbers: numbers.slice(1) } };
}

/** CSV text (and its size in bytes) to a table, or the refusal to show. */
export function parseCsv(text: string, options: SheetOptions, bytes: number = new TextEncoder().encode(text).length): SheetResult {
  const refusal = sizeRefusal(bytes, options);
  if (refusal) return { ok: false, message: refusal };
  return toTable(splitCsv(text), options);
}
