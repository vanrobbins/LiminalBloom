// Reads for the weekly stock log and a product's stock history (spec §3.3b, §3.4, §5.1, §5.1b). Everything
// takes the store id from the session. Logs and lines go through withStore (row-level security pins the store);
// the history also names the company a send came from, and stock_allocations has no grant for store staff
// (spec §3.5), so that one read runs as the owner with the store id in every filter and exposes only the
// company's name.

import "server-only";

import { and, desc, eq, ilike, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { companies, productSizes, products, stockAllocations, stockMovements, stockReportLines, stockReports, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import type { SavedMapping } from "./columns";
import type { CatalogProduct } from "./match";
import { currentWeek, lastFullWeek } from "./week";

export const HISTORY_PAGE = 10;

export type StockMovementRow = {
  id: string;
  kind: "report" | "allocation";
  delta: number;
  quantityAfter: number;
  sizeId: string | null;
  sizeLabel: string | null;
  createdAt: Date;
  actorName: string;
  /** Report movements: the week's Monday, what the line said, and whether a later upload of that week replaced the log. */
  weekStart: string | null;
  onHand: number | null;
  sold: number | null;
  replaced: boolean;
  /** Allocation movements: the company that sent it. */
  company: string | null;
};

/** A product's movements, newest first; `hasMore` when another page follows. */
export async function stockHistory(storeId: string, productId: string, { limit = HISTORY_PAGE, offset = 0 }: { limit?: number; offset?: number } = {}): Promise<{ rows: StockMovementRow[]; hasMore: boolean }> {
  const found = await db
    .select({
      id: stockMovements.id,
      kind: stockMovements.kind,
      delta: stockMovements.delta,
      quantityAfter: stockMovements.quantityAfter,
      sizeId: stockMovements.sizeId,
      sizeLabel: productSizes.label,
      createdAt: stockMovements.createdAt,
      actorName: stockMovements.actorName,
      weekStart: stockReports.weekStart,
      state: stockReports.state,
      onHand: stockReportLines.onHand,
      sold: stockReportLines.sold,
      company: companies.name,
    })
    .from(stockMovements)
    .leftJoin(productSizes, eq(productSizes.id, stockMovements.sizeId))
    .leftJoin(stockReports, and(eq(stockReports.storeId, stockMovements.storeId), eq(stockReports.id, stockMovements.reportId)))
    .leftJoin(
      stockReportLines,
      and(
        eq(stockReportLines.reportId, stockMovements.reportId),
        eq(stockReportLines.productId, stockMovements.productId),
        sql`${stockReportLines.sizeId} is not distinct from ${stockMovements.sizeId}`,
      ),
    )
    .leftJoin(stockAllocations, eq(stockAllocations.id, stockMovements.allocationId))
    .leftJoin(companies, eq(companies.id, stockAllocations.companyId))
    .where(and(eq(stockMovements.storeId, storeId), eq(stockMovements.productId, productId)))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(limit + 1)
    .offset(offset);
  const rows = found.slice(0, limit).map(
    ({ state, kind, ...r }): StockMovementRow => ({ ...r, kind: kind as StockMovementRow["kind"], replaced: state === "replaced" }),
  );
  return { rows, hasMore: found.length > limit };
}

export type StockLog = {
  id: string;
  weekStart: string;
  state: "current" | "replaced";
  fileName: string;
  submittedByName: string;
  createdAt: Date;
  products: number;
  onHand: number;
  sold: number;
  skipped: number;
};
export type StockLogEntry = StockLog & { replaced: StockLog[] };

/** Past logs, newest week first, each current log carrying the logs it replaced. */
export async function stockLogs(storeId: string, { weeks = 26 }: { weeks?: number } = {}): Promise<StockLogEntry[]> {
  const [rows] = await withStore(storeId, [
    db
      .select({
        id: stockReports.id,
        weekStart: stockReports.weekStart,
        state: stockReports.state,
        fileName: stockReports.fileName,
        submittedByName: stockReports.submittedByName,
        createdAt: stockReports.createdAt,
        skipped: stockReports.linesSkipped,
        products: sql<number>`count(distinct ${stockReportLines.productId})::int`,
        onHand: sql<number>`coalesce(sum(${stockReportLines.onHand}), 0)::int`,
        sold: sql<number>`coalesce(sum(${stockReportLines.sold}), 0)::int`,
      })
      .from(stockReports)
      .leftJoin(stockReportLines, eq(stockReportLines.reportId, stockReports.id))
      .where(sql`${stockReports.weekStart} in (select distinct week_start from stock_reports order by week_start desc limit ${weeks})`)
      .groupBy(stockReports.id)
      .orderBy(desc(stockReports.weekStart), desc(stockReports.createdAt)),
  ] as const);
  const logs = rows.map((r): StockLog => ({ ...r, state: r.state as StockLog["state"] }));
  const out: StockLogEntry[] = [];
  for (const log of logs) {
    const head = out.find((e) => e.weekStart === log.weekStart);
    if (log.state === "replaced" && head) head.replaced.push(log);
    else if (log.state === "current") out.push({ ...log, replaced: [] });
  }
  return out;
}

export type StockLogLine = { productId: string; name: string; color: string; styleNumber: string | null; sizeLabel: string | null; onHand: number | null; sold: number | null };

/** One log's lines by product name, 50 at a time; `query` matches name, style number, colour or size. */
export async function stockLogLines(storeId: string, reportId: string, { query, limit = 50, offset = 0 }: { query?: string; limit?: number; offset?: number } = {}): Promise<{ lines: StockLogLine[]; hasMore: boolean }> {
  const text = query?.trim().replace(/[\\%_]/g, "\\$&");
  const match = text ? or(ilike(products.name, `%${text}%`), ilike(products.styleNumber, `%${text}%`), ilike(products.color, `%${text}%`), ilike(productSizes.label, `%${text}%`)) : undefined;
  const [rows] = await withStore(storeId, [
    db
      .select({
        productId: products.id,
        name: products.name,
        color: products.color,
        styleNumber: products.styleNumber,
        sizeLabel: productSizes.label,
        onHand: stockReportLines.onHand,
        sold: stockReportLines.sold,
      })
      .from(stockReportLines)
      .innerJoin(products, eq(products.id, stockReportLines.productId))
      .leftJoin(productSizes, eq(productSizes.id, stockReportLines.sizeId))
      .where(and(eq(stockReportLines.reportId, reportId), match))
      .orderBy(products.name, products.color, productSizes.position)
      .limit(limit + 1)
      .offset(offset),
  ] as const);
  return { lines: rows.slice(0, limit), hasMore: rows.length > limit };
}

const names = ["product", "onHand", "sold"] as const;

/** The column names the store used last time, for the next upload's first guess; null before its first log. */
export async function lastMapping(storeId: string): Promise<SavedMapping | null> {
  const [rows] = await withStore(storeId, [
    db.select({ columns: stockReports.columns }).from(stockReports).orderBy(desc(stockReports.createdAt)).limit(1),
  ] as const);
  const saved = rows[0]?.columns;
  if (!saved || typeof saved !== "object") return null;
  const out = {} as SavedMapping;
  for (const field of names) {
    const value = (saved as Record<string, unknown>)[field];
    out[field] = typeof value === "string" ? value : null;
  }
  return out;
}

export type ThisWeek = {
  /** The week due: the last full week (Monday to Sunday), in the store's time zone. */
  week: string;
  /** The current log for it, or null: "Not sent yet". */
  sent: { id: string; by: string; at: Date } | null;
  /** The week now under way, for the picker's upper bound. */
  current: string;
};

/** "This week's log": the last full week and who sent its log, if anyone. */
export async function thisWeeksLog(storeId: string, zone: string, now: Date = new Date()): Promise<ThisWeek> {
  const week = lastFullWeek(zone, now);
  const [rows] = await withStore(storeId, [
    db
      .select({ id: stockReports.id, by: stockReports.submittedByName, at: stockReports.createdAt })
      .from(stockReports)
      .where(and(eq(stockReports.weekStart, week), eq(stockReports.state, "current"))),
  ] as const);
  return { week, sent: rows[0] ?? null, current: currentWeek(zone, now) };
}

/** The current log for a week, for the upload's "Replaces the log Jo sent Tue". */
export async function currentLogFor(storeId: string, week: string): Promise<{ by: string; at: Date } | null> {
  const [rows] = await withStore(storeId, [
    db
      .select({ by: stockReports.submittedByName, at: stockReports.createdAt })
      .from(stockReports)
      .where(and(eq(stockReports.weekStart, week), eq(stockReports.state, "current"))),
  ] as const);
  return rows[0] ?? null;
}

/** Everything the upload can match a row to: the store's catalog with what it carries and each product's sizes. */
export async function stockCatalog(storeId: string): Promise<CatalogProduct[]> {
  const [rows, sizes] = await withStore(storeId, [
    db
      .select({ id: products.id, name: products.name, styleNumber: products.styleNumber, carried: sql<boolean>`${storeProducts.productId} is not null` })
      .from(products)
      .leftJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId))),
    db.select({ id: productSizes.id, productId: productSizes.productId, sku: productSizes.sku }).from(productSizes),
  ] as const);
  const byProduct = new Map<string, { id: string; sku: string | null }[]>();
  for (const s of sizes) byProduct.set(s.productId, [...(byProduct.get(s.productId) ?? []), { id: s.id, sku: s.sku }]);
  return rows.map((r) => ({ ...r, sizes: byProduct.get(r.id) ?? [] }));
}
