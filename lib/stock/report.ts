// Submitting a weekly stock log (spec §3.3b, §4.1 step 5, §12.4). The browser sends matched rows; this
// re-checks every one against the store (carried product, size of that product), then writes in one
// batch inside withStore, so row-level security pins the store: lock, replace the same week's current
// log, insert the report and its lines, and, only when no later week has a current log, set on hand
// with one movement per on-hand line. Stock writes never touch store_products.version.

import "server-only";

import { randomUUID } from "node:crypto";

import { inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { productSizes, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { storeTimezone } from "@/lib/store-settings";

import { submitPayload, type LogLineInput, type SubmitPayload } from "./schemas";
import { isValidWeek } from "./week";

export type StockActor = { userId: string; name: string };

export type SubmitOutcome =
  | { status: "saved"; reportId: string; lines: number; products: number; late: boolean; replaced: boolean }
  | { status: "invalid"; message: string };

const invalid = (message: string): SubmitOutcome => ({ status: "invalid", message });

/** The first thing wrong with the lines against this store, or null. Reads inside withStore: another store's or catalog's rows are invisible. */
async function lineProblem(storeId: string, lines: LogLineInput[]): Promise<string | null> {
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const sizeIds = [...new Set(lines.flatMap((l) => (l.sizeId ? [l.sizeId] : [])))];
  const [carried, sizes, sized] = await withStore(storeId, [
    db.select({ id: storeProducts.productId }).from(storeProducts).where(inArray(storeProducts.productId, productIds)),
    db
      .select({ id: productSizes.id, productId: productSizes.productId })
      .from(productSizes)
      .where(sizeIds.length > 0 ? inArray(productSizes.id, sizeIds) : sql`false`),
    db.selectDistinct({ productId: productSizes.productId }).from(productSizes).where(inArray(productSizes.productId, productIds)),
  ] as const);
  const carriedIds = new Set(carried.map((r) => r.id));
  const sizeOwner = new Map(sizes.map((r) => [r.id, r.productId]));
  const hasSizes = new Set(sized.map((r) => r.productId));
  const seen = new Set<string>();
  for (const line of lines) {
    if (!carriedIds.has(line.productId)) return "A product in this log isn't carried here.";
    if (line.sizeId === null && hasSizes.has(line.productId)) return "A product with sizes needs a line per size.";
    if (line.sizeId !== null && sizeOwner.get(line.sizeId) !== line.productId) return "A size in this log doesn't belong to its product.";
    const key = `${line.productId}|${line.sizeId ?? ""}`;
    if (seen.has(key)) return "A product or size appears twice in this log.";
    seen.add(key);
  }
  return null;
}

export async function submitStockLog(storeId: string, actor: StockActor, input: unknown): Promise<SubmitOutcome> {
  const parsed = submitPayload.safeParse(input);
  if (!parsed.success) return invalid("That log couldn't be read. Upload it again.");
  const payload: SubmitPayload = parsed.data;
  const zone = await storeTimezone(storeId);
  if (!isValidWeek(payload.week, zone)) return invalid("Pick a Monday that isn't in the future.");
  const problem = await lineProblem(storeId, payload.lines);
  if (problem) return invalid(problem);

  const reportId = randomUUID();
  const W = sql`${payload.week}::date`;
  const rows = sql`jsonb_to_recordset(${JSON.stringify(payload.lines)}::jsonb) as x("productId" uuid, "sizeId" uuid, "onHand" int, "sold" int)`;
  const newest = sql`not exists (select 1 from stock_reports r where r.store_id = ${storeId} and r.state = 'current' and r.week_start > ${W})`;

  try {
    const results = await withStore(storeId, [
      // One log at a time per store; the product rows are then locked in key order so a send can't deadlock with this.
      db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${storeId}, 0))`),
      db.execute(sql`
        select sp.product_id from store_products sp
        where sp.store_id = ${storeId} and sp.product_id in (select "productId" from ${rows})
        order by sp.store_id, sp.product_id for update`),
      db.execute(sql`update stock_reports set state = 'replaced' where store_id = ${storeId} and week_start = ${W} and state = 'current' returning id`),
      db.execute(sql`
        insert into stock_reports (id, store_id, week_start, state, file_name, columns, lines_applied, lines_skipped, submitted_by, submitted_by_name)
        values (${reportId}::uuid, ${storeId}, ${W}, 'current', ${payload.fileName}, ${JSON.stringify(payload.columns)}::jsonb, ${payload.lines.length}, ${payload.skipped}, ${actor.userId}, ${actor.name})`),
      db.execute(sql`
        insert into stock_report_lines (report_id, store_id, product_id, size_id, on_hand, sold)
        select ${reportId}::uuid, ${storeId}, "productId", "sizeId", "onHand", "sold" from ${rows}`),
      // A late log (an earlier week than one already logged): `newest` is false, so no line qualifies and nothing changes.
      db.execute(sql`
        with lines as (
          select "productId" as product_id, "sizeId" as size_id, "onHand" as on_hand from ${rows}
          where "onHand" is not null and ${newest}
        ), prev as (
          select l.product_id, l.size_id, l.on_hand,
                 case when l.size_id is null then sp.quantity else ss.quantity end as before
          from lines l
          join store_products sp on sp.store_id = ${storeId} and sp.product_id = l.product_id
          left join store_size_stock ss on ss.store_id = ${storeId} and ss.size_id = l.size_id
        ), sized as (
          insert into store_size_stock (store_id, product_id, size_id, quantity)
          select ${storeId}, product_id, size_id, on_hand from prev where size_id is not null
          on conflict (store_id, size_id) do update set quantity = excluded.quantity
          returning size_id
        ), moved as (
          insert into stock_movements (store_id, product_id, size_id, kind, delta, quantity_after, report_id, actor_id, actor_name)
          select ${storeId}, product_id, size_id, 'report', on_hand - coalesce(before, 0), on_hand, ${reportId}::uuid, ${actor.userId}, ${actor.name} from prev
          returning id
        ), totals as (
          select product_id, sum(on_hand - coalesce(before, 0))::int as delta from prev group by product_id
        )
        update store_products sp set quantity = coalesce(sp.quantity, 0) + t.delta
        from totals t where sp.store_id = ${storeId} and sp.product_id = t.product_id
        returning sp.product_id`),
      db.execute(sql`select exists (select 1 from stock_reports r where r.store_id = ${storeId} and r.state = 'current' and r.week_start > ${W}) as late`),
    ] as const);
    const [, , replaced, , , applied, late] = results;
    return {
      status: "saved",
      reportId,
      lines: payload.lines.length,
      products: applied.rows.length,
      late: (late.rows[0] as { late: boolean }).late,
      replaced: replaced.rows.length > 0,
    };
  } catch (error) {
    const reason = (error as { cause?: Error }).cause?.message ?? (error as Error).message;
    if (/store_products_quantity|store_size_stock_quantity/.test(reason)) return invalid("That would put more than 99,999 of a product on hand.");
    throw error;
  }
}
