// Guessing which column of a stock log file is which (spec §4.1 step 3). The person
// can re-point or skip any; reused by the 0.8.6 import.

import type { StockTable } from "./csv";
import { STOCK_TEXT } from "./text";

export type StockField = "product" | "onHand" | "sold";
/** Column index per field, null = skipped. */
export type ColumnMapping = Record<StockField, number | null>;
/** The mapping as header names, stored with the report (`columns`) and reused as next week's guess. */
export type SavedMapping = Record<StockField, string | null>;

const FIELDS: StockField[] = ["product", "onHand", "sold"];

// Most specific first; the first pattern that any header matches wins, leftmost header on a tie.
const HEADER_PATTERNS: Record<StockField, RegExp[]> = {
  product: [
    /^(style|sku|item|product)\s*(number|no|num|nbr|#|code|id)$/,
    /^(style|sku|item)$/,
    /^(upc|barcode)$/,
    /^(product|item|style)?\s*(name|description|desc)$/,
    /^product$/,
  ],
  sold: [/^(units?\s+)?sold(\s+(qty|quantity|units?))?$/, /^(qty|quantity|units?)\s+sold$/, /^(unit\s+)?sales$/, /^sold/],
  onHand: [
    /^(units?\s+)?on[\s-]?hand(\s+(qty|quantity|units?))?$/,
    /^(qty|quantity)(\s+on[\s-]?hand)?$/,
    /^(current\s+)?(stock|inventory)(\s+(qty|quantity|level|count))?$/,
    /^(units?|count)$/,
    /on[\s-]?hand/,
  ],
};

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function isCount(value: string): boolean {
  return /^\d+(\.0+)?$/.test(value.replace(/,/g, ""));
}

/** True when every non-blank sample in the column is a whole number (and there is at least one). */
function looksNumeric(samples: string[][], col: number): boolean {
  const values = samples.map((r) => r[col] ?? "").filter((v) => v !== "");
  return values.length > 0 && values.every(isCount);
}

/** Last week's mapping applied by header name; null unless every column it named is still in the file. */
function fromSaved(header: string[], saved: SavedMapping): ColumnMapping | null {
  const names = header.map(norm);
  const out: ColumnMapping = { product: null, onHand: null, sold: null };
  for (const field of FIELDS) {
    const wanted = saved[field];
    if (wanted === null) continue;
    const at = names.indexOf(norm(wanted));
    if (at < 0) return null;
    out[field] = at;
  }
  return out.product === null ? null : out;
}

/** The app's guess from header names and sample values; last week's mapping wins when its headers match. */
export function guessColumns(table: StockTable, saved?: SavedMapping | null): ColumnMapping {
  if (saved) {
    const reused = fromSaved(table.header, saved);
    if (reused) return reused;
  }
  const names = table.header.map(norm);
  const taken = new Set<number>();
  const out: ColumnMapping = { product: null, onHand: null, sold: null };
  // Sold first, so "Qty sold" is never read as on hand.
  for (const field of ["sold", "product", "onHand"] as const) {
    for (const pattern of HEADER_PATTERNS[field]) {
      const at = names.findIndex((n, i) => !taken.has(i) && pattern.test(n));
      if (at >= 0) {
        out[field] = at;
        taken.add(at);
        break;
      }
    }
  }
  const samples = table.rows.slice(0, 20);
  if (out.onHand === null && out.sold === null) {
    const numeric = names.findIndex((_, i) => !taken.has(i) && looksNumeric(samples, i));
    if (numeric >= 0) {
      out.onHand = numeric;
      taken.add(numeric);
    }
  }
  if (out.product === null) {
    const text = names.findIndex((_, i) => !taken.has(i) && !looksNumeric(samples, i));
    out.product = text >= 0 ? text : null;
  }
  return out;
}

/** The mapping as header names, for the report record. */
export function mappingToSaved(table: StockTable, mapping: ColumnMapping): SavedMapping {
  const name = (i: number | null) => (i === null ? null : (table.header[i] ?? null));
  return { product: name(mapping.product), onHand: name(mapping.onHand), sold: name(mapping.sold) };
}

/** Re-points one field; a column used by another field moves to this one (the other becomes skipped). */
export function setColumn(mapping: ColumnMapping, field: StockField, column: number | null): ColumnMapping {
  const next = { ...mapping, [field]: column };
  if (column !== null) for (const other of FIELDS) if (other !== field && next[other] === column) next[other] = null;
  return next;
}

/** The message to show when the mapping can't be used, or null. */
export function validateMapping(mapping: ColumnMapping): string | null {
  if (mapping.product === null) return STOCK_TEXT.needProduct;
  if (mapping.onHand === null && mapping.sold === null) return STOCK_TEXT.needQuantity;
  return null;
}
