// Who sent a week's stock log (0.7.4 spec §5.5, 0.7.9 F-S1): every store of the company with its current log for the picked
// week (a Monday), or none. Run as the table owner after the company guard; `regionId` is null for a
// company-wide reader and a regional manager's region otherwise ("" reads nothing), as in company-reads.ts.

import "server-only";

import { and, eq, ilike, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { productSizes, products, stockReportLines, stockReports, storeProfiles } from "@/db/schema";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

import type { StockLogLine } from "./stock-logs";

export type WeeklyLogRow = {
  storeId: string;
  storeName: string;
  regionName: string | null;
  zone: string;
  sent: { reportId: string; by: string; at: Date; sold: number; products: number } | null;
};

export async function weeklyLogs(companyId: string, regionId: string | null, week: string): Promise<WeeklyLogRow[]> {
  if (regionId === "") return [];
  const res = await db.execute(sql`
    select prof.store_id, o.name as store_name, r.name as region_name, wk.zone, rp.id as report_id, rp.submitted_by_name as by, rp.created_at as at,
      (select coalesce(sum(l.sold), 0)::int from stock_report_lines l where l.report_id = rp.id) as sold,
      (select count(*)::int from stock_report_lines l where l.report_id = rp.id) as products
    from store_profiles prof
    join organization o on o.id = prof.store_id
    left join regions r on r.id = prof.region_id
    left join store_settings ss on ss.store_id = prof.store_id
    cross join lateral (select coalesce(ss.timezone, ${DEFAULT_TIMEZONE}) as zone) wk
    left join stock_reports rp on rp.store_id = prof.store_id and rp.state = 'current'
      and rp.week_start = ${week}::date
    where prof.company_id = ${companyId} and ${regionId === null ? sql`true` : sql`prof.region_id::text = ${regionId}`}
    order by o.name, prof.store_id`);
  return (res.rows as { store_id: string; store_name: string; region_name: string | null; zone: string; report_id: string | null; by: string | null; at: string | null; sold: number | null; products: number | null }[]).map(
    (r): WeeklyLogRow => ({
      storeId: r.store_id,
      storeName: r.store_name,
      regionName: r.region_name,
      zone: r.zone,
      sent: r.report_id !== null && r.by !== null && r.at !== null ? { reportId: r.report_id, by: r.by, at: new Date(r.at), sold: r.sold ?? 0, products: r.products ?? 0 } : null,
    }),
  );
}

/**
 * One log's lines for a company reader (0.7.9 F-S1), by product name, 50 at a time. The store id is the guard-checked one:
 * the store must belong to the company (and to the manager's region, `regionId`, "" reads nothing) and the report must be
 * that store's, or this returns null ("not found") and reads no lines. Runs as the owner with the store id in every filter.
 */
export async function companyLogLines(
  companyId: string,
  regionId: string | null,
  storeId: string,
  reportId: string,
  { query, limit = 50, offset = 0 }: { query?: string; limit?: number; offset?: number } = {},
): Promise<{ lines: StockLogLine[]; hasMore: boolean } | null> {
  if (regionId === "") return null;
  const [owned] = await db
    .select({ id: stockReports.id })
    .from(stockReports)
    .innerJoin(storeProfiles, eq(storeProfiles.storeId, stockReports.storeId))
    .where(and(eq(stockReports.id, reportId), eq(stockReports.storeId, storeId), eq(storeProfiles.companyId, companyId), regionId === null ? undefined : sql`${storeProfiles.regionId}::text = ${regionId}`));
  if (!owned) return null;
  const text = query?.trim().replace(/[\\%_]/g, "\\$&");
  const match = text ? or(ilike(products.name, `%${text}%`), ilike(products.styleNumber, `%${text}%`), ilike(products.color, `%${text}%`), ilike(productSizes.label, `%${text}%`)) : undefined;
  const rows = await db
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
    .innerJoin(stockReports, and(eq(stockReports.id, stockReportLines.reportId), eq(stockReports.storeId, storeId)))
    .innerJoin(products, eq(products.id, stockReportLines.productId))
    .leftJoin(productSizes, eq(productSizes.id, stockReportLines.sizeId))
    .where(and(eq(stockReportLines.reportId, reportId), match))
    .orderBy(products.name, products.color, productSizes.position)
    .limit(limit + 1)
    .offset(offset);
  return { lines: rows.slice(0, limit), hasMore: rows.length > limit };
}
