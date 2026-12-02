// A product's stock history and the upload's catalog (spec §3.4, §5.1, §5.1b). The history takes the store id from the
// session and also names the company a send came from; stock_allocations has no grant for store staff (spec §3.5),
// so that read runs as the owner with the store id in every filter and exposes only the company's name. The weekly
// logs live in stock-logs.ts.

import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { companies, productSizes, products, stockAllocations, stockMovements, stockReportLines, stockReports, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import type { CatalogProduct } from "./match";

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
