// Guessing which column of an import file is which (0.8.6 spec §4.2). Pure. Header patterns first,
// most specific first, a column taken by one field is never offered to the next; then sample values
// fill what the headers didn't. Nothing is forced: a field with no confident match stays skipped.

import { COLOR_WORDS } from "@/lib/products/colors";
import { parsePrice } from "@/lib/products/price";
import type { SheetTable } from "@/lib/sheet/csv";
import { looksNumeric, norm, sampleColumn } from "@/lib/sheet/mapping";

import { NO_MAPPING, type CatalogCategory, type ImportField, type ImportMapping } from "./fields";

const HEADERS: Record<ImportField, RegExp[]> = {
  styleNumber: [
    /^style (number|no|num|#|code)$/, /^style$/, /^(variant )?sku$/, /^item (number|no|num|#|code)$/,
    /^article( (number|no|code))?$/, /^(upc|barcode)$/, /^product (code|id)$/,
  ],
  price: [/^(variant |unit )?(retail )?price( (usd|\$))?$/, /^(retail|msrp)$/],
  category: [/^(product )?category$/, /^(department|dept)$/, /^class$/, /^(product )?type$/],
  brand: [/^(brand|label|vendor|manufacturer|designer)$/],
  color: [/^colou?r( name)?$/, /^colorway$/, /^shade$/],
  name: [/^(product |item |style )?name$/, /^title$/, /^(product )?(description|desc)$/, /^(product|item)$/],
};
const ORDER: ImportField[] = ["styleNumber", "price", "category", "brand", "color", "name"];
const SAMPLES = 20;
const plainNumber = (v: string) => /^[\d.,$\s-]+$/.test(v);

type Pick = (samples: string[][], col: number, categories: string[]) => boolean;

const SAMPLE_TESTS: Partial<Record<ImportField, Pick>> = {
  price: (rows, col) => {
    const values = sampleColumn(rows, col);
    const parsed = values.map((v) => parsePrice(v));
    return values.length > 0 && parsed.every((p) => p.ok && p.cents !== null) && values.some((v) => /[.$]/.test(v));
  },
  styleNumber: (rows, col) => {
    const values = sampleColumn(rows, col);
    if (values.length === 0 || values.every(plainNumber)) return false;
    const distinct = new Set(values.map((v) => v.toLowerCase())).size;
    return values.every((v) => v.length <= 40 && !/\s/.test(v)) && distinct >= values.length * 0.9 && values.filter((v) => /\d/.test(v)).length >= values.length / 2;
  },
  category: (rows, col, categories) => {
    const values = sampleColumn(rows, col).map((v) => v.toLowerCase());
    const distinct = new Set(values).size;
    return values.length > 0 && distinct <= 30 && distinct < values.length && values.filter((v) => categories.includes(v)).length >= values.length / 2;
  },
  color: (rows, col) => {
    const values = sampleColumn(rows, col);
    const hits = values.filter((v) => v.toLowerCase().split(/[^a-z]+/).some((w) => w in COLOR_WORDS));
    return values.length > 0 && hits.length >= values.length / 2;
  },
};

/** The app's guess from header names and sample values. `categories` are the catalog's existing category names. */
export function guessColumns(table: SheetTable, categories: CatalogCategory[] = []): ImportMapping {
  const names = table.header.map(norm);
  const taken = new Set<number>();
  const out: ImportMapping = { ...NO_MAPPING };
  const claim = (field: ImportField, at: number) => {
    out[field] = at;
    taken.add(at);
  };
  for (const field of ORDER) {
    for (const pattern of HEADERS[field]) {
      const at = names.findIndex((n, i) => !taken.has(i) && pattern.test(n));
      if (at >= 0) {
        claim(field, at);
        break;
      }
    }
  }
  const samples = table.rows.slice(0, SAMPLES);
  const known = categories.map((c) => c.name.trim().toLowerCase());
  for (const field of ORDER) {
    const test = SAMPLE_TESTS[field];
    if (out[field] !== null || !test) continue;
    const at = names.findIndex((_, i) => !taken.has(i) && test(samples, i, known));
    if (at >= 0) claim(field, at);
  }
  if (out.name === null) {
    let best = -1;
    let bestLength = 0;
    names.forEach((_, i) => {
      const values = sampleColumn(samples, i);
      if (taken.has(i) || values.length === 0 || looksNumeric(samples, i) || values.every(plainNumber)) return;
      const average = values.reduce((sum, v) => sum + v.length, 0) / values.length;
      if (average > bestLength) {
        best = i;
        bestLength = average;
      }
    });
    if (best >= 0) claim("name", best);
  }
  return out;
}
