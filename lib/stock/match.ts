// Matching log rows to the store's carried products (spec §4.1 step 4, §12.4).
// Pure: the catalog snapshot is passed in. Most specific first: a size's SKU, then a
// colorway's style number (only when it has no sizes), then an exact name when only
// one product has it. Case-insensitive and trimmed.

import type { ColumnMapping } from "./columns";
import type { StockTable } from "./csv";
import { MAX_QUANTITY } from "./limits";
import {
  skipBadOnHand,
  skipBadSold,
  skipHasSizes,
  skipNoNumbers,
  skipNoProduct,
  skipNoStyle,
  skipNotCarried,
  skipTwoNamed,
  skipTwoStyles,
  totalsText,
  type LogTotals,
} from "./text";

export type CatalogSize = { id: string; sku: string | null };
export type CatalogProduct = {
  id: string;
  name: string;
  styleNumber: string | null;
  /** Carried by the store the log is for. */
  carried: boolean;
  sizes: CatalogSize[];
};

export type MatchedLine = {
  productId: string;
  sizeId: string | null;
  onHand: number | null;
  sold: number | null;
  /** File row, counting the header as row 1. */
  row: number;
  /** True when this row replaced an earlier row for the same product / size. */
  duplicate: boolean;
};
export type SkippedRow = { row: number; value: string; reason: string };
export type ReplacedRow = { row: number; replacedBy: number };

export type MatchResult = {
  lines: MatchedLine[];
  skipped: SkippedRow[];
  /** Earlier rows overwritten by a later row for the same product / size (last row wins). */
  replaced: ReplacedRow[];
  totals: LogTotals;
  totalsText: string;
};

const key = (s: string) => s.trim().toLowerCase();

/** A whole number 0–99999 from a cell: blank = null (nothing given), anything else bad = "bad". */
function parseQuantity(cell: string | undefined): number | null | "bad" {
  const text = (cell ?? "").trim().replace(/,/g, "");
  if (text === "") return null;
  if (!/^\d+(\.0+)?$/.test(text)) return "bad";
  const n = Number(text);
  return n > MAX_QUANTITY ? "bad" : n;
}

type Target = { productId: string; sizeId: string | null } | { skip: string };

function buildLookup(catalog: CatalogProduct[]) {
  const bySku = new Map<string, { product: CatalogProduct; size: CatalogSize }>();
  const byStyle = new Map<string, CatalogProduct[]>();
  const byName = new Map<string, CatalogProduct[]>();
  for (const product of catalog) {
    for (const size of product.sizes) if (size.sku && key(size.sku)) bySku.set(key(size.sku), { product, size });
    if (product.styleNumber && key(product.styleNumber)) {
      const k = key(product.styleNumber);
      byStyle.set(k, [...(byStyle.get(k) ?? []), product]);
    }
    const n = key(product.name);
    if (n) byName.set(n, [...(byName.get(n) ?? []), product]);
  }
  return { bySku, byStyle, byName };
}

/** Matches the product cells of a file to carried products and reads on hand / sold. */
export function matchRows(table: StockTable, mapping: ColumnMapping, catalog: CatalogProduct[]): MatchResult {
  const lookup = buildLookup(catalog);

  function forProduct(product: CatalogProduct, value: string): Target {
    if (!product.carried) return { skip: skipNotCarried(value) };
    if (product.sizes.length > 0) return { skip: skipHasSizes(product.name) };
    return { productId: product.id, sizeId: null };
  }

  function find(value: string): Target {
    const k = key(value);
    const sized = lookup.bySku.get(k);
    if (sized) return sized.product.carried ? { productId: sized.product.id, sizeId: sized.size.id } : { skip: skipNotCarried(value) };
    const styled = lookup.byStyle.get(k);
    if (styled) return styled.length > 1 ? { skip: skipTwoStyles(value) } : forProduct(styled[0], value);
    const named = lookup.byName.get(k);
    if (named) return named.length > 1 ? { skip: skipTwoNamed(named[0].name) } : forProduct(named[0], value);
    return { skip: skipNoStyle(value) };
  }

  const skipped: SkippedRow[] = [];
  const replaced: ReplacedRow[] = [];
  const winners = new Map<string, MatchedLine>();

  table.rows.forEach((cells, index) => {
    const row = index + 2;
    const value = mapping.product === null ? "" : (cells[mapping.product] ?? "").trim();
    const skip = (reason: string) => skipped.push({ row, value, reason });
    if (value === "") return skip(skipNoProduct);
    const target = find(value);
    if ("skip" in target) return skip(target.skip);
    const onHand = mapping.onHand === null ? null : parseQuantity(cells[mapping.onHand]);
    if (onHand === "bad") return skip(skipBadOnHand);
    const sold = mapping.sold === null ? null : parseQuantity(cells[mapping.sold]);
    if (sold === "bad") return skip(skipBadSold);
    if (onHand === null && sold === null) return skip(skipNoNumbers);
    const id = `${target.productId}|${target.sizeId ?? ""}`;
    const earlier = winners.get(id);
    if (earlier) replaced.push({ row: earlier.row, replacedBy: row });
    winners.set(id, { ...target, onHand, sold, row, duplicate: earlier !== undefined });
  });

  const lines = [...winners.values()].sort((a, b) => a.row - b.row);
  const totals: LogTotals = {
    products: new Set(lines.map((l) => l.productId)).size,
    onHand: lines.reduce((sum, l) => sum + (l.onHand ?? 0), 0),
    sold: lines.reduce((sum, l) => sum + (l.sold ?? 0), 0),
    hasOnHand: lines.some((l) => l.onHand !== null),
    hasSold: lines.some((l) => l.sold !== null),
    skipped: skipped.length,
  };
  return { lines, skipped, replaced, totals, totalsText: totalsText(totals) };
}

/** One colorway's total across its size lines (sizes of one colorway sum into it); null when no line gave the number. */
export function colorwayTotals(lines: MatchedLine[]): Map<string, { onHand: number | null; sold: number | null }> {
  const out = new Map<string, { onHand: number | null; sold: number | null }>();
  for (const line of lines) {
    const total = out.get(line.productId) ?? { onHand: null, sold: null };
    if (line.onHand !== null) total.onHand = (total.onHand ?? 0) + line.onHand;
    if (line.sold !== null) total.sold = (total.sold ?? 0) + line.sold;
    out.set(line.productId, total);
  }
  return out;
}
