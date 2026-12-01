// The stock that joins a product read (0.7.4 spec §5.1): `quantity` from store_products, what the newest current
// log said was sold, and what a company sent today. Read after the product rows, like locationsFor, so the big
// product queries stay as they are. Store reads go through withStore; the ledger has no store grant, so the
// "arrived today" read runs as the owner with the store id in the filter (as lib/stock/history.ts does).

import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { stockMovements, stockReportLines, stockReports, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";

import type { StockInfo } from "./stock-text";

export type { StockInfo };

/** Stock for these colorways; a product with no row (not carried here) has no entry. */
export async function stockFor(storeId: string, productIds: readonly string[]): Promise<Map<string, StockInfo>> {
  const out = new Map<string, StockInfo>();
  if (productIds.length === 0) return out;
  const ids = [...productIds];
  const zone = await storeTimezone(storeId);
  const today = storeToday(zone);
  const [[quantities, sold], arrived] = await Promise.all([
    withStore(storeId, [
      db.select({ id: storeProducts.productId, quantity: storeProducts.quantity }).from(storeProducts).where(and(eq(storeProducts.storeId, storeId), inArray(storeProducts.productId, ids))),
      db
        .select({ id: stockReportLines.productId, sold: sql<number | null>`sum(${stockReportLines.sold})::int` })
        .from(stockReportLines)
        .innerJoin(stockReports, eq(stockReports.id, stockReportLines.reportId))
        .where(
          and(
            inArray(stockReportLines.productId, ids),
            eq(stockReports.state, "current"),
            sql`${stockReports.weekStart} = (select max(week_start) from stock_reports where state = 'current')`,
          ),
        )
        .groupBy(stockReportLines.productId),
    ] as const),
    db
      .select({ id: stockMovements.productId, arrived: sql<number>`sum(${stockMovements.delta})::int` })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.storeId, storeId),
          eq(stockMovements.kind, "allocation"),
          inArray(stockMovements.productId, ids),
          sql`(${stockMovements.createdAt} at time zone ${zone})::date = ${today}::date`,
        ),
      )
      .groupBy(stockMovements.productId),
  ]);
  const soldBy = new Map(sold.map((r) => [r.id, r.sold]));
  const arrivedBy = new Map(arrived.map((r) => [r.id, r.arrived]));
  for (const { id, quantity } of quantities) out.set(id, { quantity, sold: soldBy.get(id) ?? null, arrivedToday: Math.max(0, arrivedBy.get(id) ?? 0) });
  return out;
}
