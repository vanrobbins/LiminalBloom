// Who sent last week's stock log (0.7.4 spec §5.5): every store of the company with its current log for the last full
// week in the store's own time zone, or none. Run as the table owner after the company guard; `regionId` is null for a
// company-wide reader and a regional manager's region otherwise ("" reads nothing), as in company-reads.ts.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

export type WeeklyLogRow = {
  storeId: string;
  storeName: string;
  regionName: string | null;
  zone: string;
  sent: { by: string; at: Date; sold: number; products: number } | null;
};

export async function weeklyLogs(companyId: string, regionId: string | null): Promise<WeeklyLogRow[]> {
  if (regionId === "") return [];
  const res = await db.execute(sql`
    select prof.store_id, o.name as store_name, r.name as region_name, wk.zone, rp.submitted_by_name as by, rp.created_at as at,
      (select coalesce(sum(l.sold), 0)::int from stock_report_lines l where l.report_id = rp.id) as sold,
      (select count(*)::int from stock_report_lines l where l.report_id = rp.id) as products
    from store_profiles prof
    join organization o on o.id = prof.store_id
    left join regions r on r.id = prof.region_id
    left join store_settings ss on ss.store_id = prof.store_id
    cross join lateral (select coalesce(ss.timezone, ${DEFAULT_TIMEZONE}) as zone) wk
    left join stock_reports rp on rp.store_id = prof.store_id and rp.state = 'current'
      and rp.week_start = date_trunc('week', now() at time zone wk.zone)::date - 7
    where prof.company_id = ${companyId} and ${regionId === null ? sql`true` : sql`prof.region_id::text = ${regionId}`}
    order by o.name, prof.store_id`);
  return (res.rows as { store_id: string; store_name: string; region_name: string | null; zone: string; by: string | null; at: string | null; sold: number | null; products: number | null }[]).map(
    (r): WeeklyLogRow => ({
      storeId: r.store_id,
      storeName: r.store_name,
      regionName: r.region_name,
      zone: r.zone,
      sent: r.by !== null && r.at !== null ? { by: r.by, at: new Date(r.at), sold: r.sold ?? 0, products: r.products ?? 0 } : null,
    }),
  );
}
