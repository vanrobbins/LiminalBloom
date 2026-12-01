// Sending stock to the stores of a target (0.7.4 spec §4.2, §3.4, §12.4). Run as the table owner from the company
// guard: the catalog comes from the guard, the target is checked against the company (send-target.ts), and the
// product, its sizes and the volume groups are checked here. A send moves only stores that already carry the
// product (it never inserts store_products), counts the others as skipped and names them, and writes one header,
// one movement per store (and size) reached and one company event, in one statement after a locking one.
// The lock statement takes the carrying rows in (store_id, product_id) order, as a log submit does (lib/stock/
// report.ts), so a log and a send can't deadlock; the main statement then starts after the lock, so it reads what
// a log that ran first committed and the colorway's cache stays equal to the ledger. Stock writes never touch version.

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { productSizes, products, volumeGroups } from "@/db/schema";
import { logCompanyEvent } from "@/lib/companies/events";

import { movementUnitsOf } from "./company-reads";
import { headerAmounts, sendInput, wantsOf, type Want } from "./send-input";
import { resolveTarget, type SendActor } from "./send-target";

export type SendOutcome =
  | { status: "sent"; allocationId: string; reached: number; skipped: number; skippedNames: string[]; units: number; replayed: boolean }
  | { status: "none-carry"; skipped: number; skippedNames: string[] }
  | { status: "invalid"; message: string }
  | { status: "not-found" | "invalid-target" }
  | { status: "refused"; message: string };

const invalid = (message: string): SendOutcome => ({ status: "invalid", message });
const one = <T>(res: { rows: unknown[] }) => res.rows[0] as T;

/** Sends `input.amounts` of one product to every store of the target that carries it. */
export async function sendStock(catalogId: string, actor: SendActor, raw: unknown): Promise<SendOutcome> {
  const parsed = sendInput.safeParse(raw);
  if (!parsed.success) return invalid("That send couldn't be read. Try again.");
  const input = parsed.data;
  const [product] = await db.select({ name: products.name, color: products.color }).from(products).where(and(eq(products.catalogId, catalogId), eq(products.id, input.productId)));
  if (!product) return { status: "not-found" };
  const target = await resolveTarget(catalogId, actor, input.target);
  if ("status" in target) return target;

  const sized = (await db.select({ id: productSizes.id }).from(productSizes).where(eq(productSizes.productId, input.productId))).map((r) => r.id);
  const wants = wantsOf(input.amounts);
  const byVolume = input.amounts.mode === "volume";
  if (sized.length > 0 ? wants.some((w) => w.sizeId === null || !sized.includes(w.sizeId)) : wants.some((w) => w.sizeId !== null)) return invalid("Those sizes don't belong to this product.");
  if (wants.length === 0) return invalid("Enter a number to send.");
  const problem = await groupProblem(actor.companyId, wants);
  if (problem) return invalid(problem);

  const gkey = byVolume ? sql`coalesce((select gsp.volume_group_id::text from store_profiles gsp where gsp.store_id = t.store_id), 'none')` : sql`'all'`;
  const lock = sql`select sp.store_id from store_products sp where sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${input.productId}::uuid
    and sp.store_id in (${target.stores}) order by sp.store_id, sp.product_id for update`;
  const { quantityPerStore, byVolume: stored } = headerAmounts(input.amounts);
  // The header keeps what was sent (`units`, no group id can be named that), so the history survives the stores' rows going.
  const byVolumeJson = stored === null ? sql`null::jsonb` : sql`${JSON.stringify(stored)}::jsonb || jsonb_build_object('units', (select coalesce(sum(qty), 0)::int from plan0))`;
  const allocationId = randomUUID();
  const label = product.color ? `${product.name} · ${product.color}` : product.name;
  const A = actor.userId;

  try {
    const [, done] = await db.batch([
      db.execute(lock),
      db.execute(sql`
        with tgt as (select t.store_id, ${gkey} as gkey from (${target.stores}) t),
        wants as (select * from jsonb_to_recordset(${JSON.stringify(wants)}::jsonb) as w(gkey text, "sizeId" uuid, qty int)),
        cur as (select sp.store_id, sp.quantity from store_products sp
          where sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${input.productId}::uuid and sp.store_id in (select store_id from tgt)),
        plan0 as (
          select c.store_id, w."sizeId" as size_id, w.qty, c.quantity as cur_q, ss.quantity as size_q
          from cur c join tgt t on t.store_id = c.store_id join wants w on w.gkey = t.gkey
          left join store_size_stock ss on ss.store_id = c.store_id and ss.size_id = w."sizeId"),
        reached as (select count(distinct store_id)::int as n from plan0),
        skipped as (
          select t.store_id, o.name from tgt t join organization o on o.id = t.store_id
          where not exists (select 1 from cur c where c.store_id = t.store_id) and exists (select 1 from wants w where w.gkey = t.gkey)),
        hdr as (
          insert into stock_allocations (id, company_id, catalog_id, product_id, target_kind, target_id, target_name, quantity_per_store, by_volume,
            stores_reached, stores_skipped, request_id, actor_id, actor_name)
          select ${allocationId}::uuid, ${actor.companyId}, ${catalogId}::uuid, ${input.productId}::uuid, ${target.kind}::text, ${target.id}::text, ${target.name}::text,
            ${quantityPerStore}::int, ${byVolumeJson},
            (select n from reached), (select count(*)::int from skipped), ${input.requestId}::uuid, ${A}::text, ${actor.name}
          where (select n from reached) > 0
          on conflict (request_id) do nothing
          returning id, stores_reached, stores_skipped),
        plan as (select p.* from plan0 p cross join hdr),
        sized as (
          insert into store_size_stock (store_id, product_id, size_id, quantity)
          select store_id, ${input.productId}::uuid, size_id, coalesce(size_q, 0) + qty from plan where size_id is not null
          on conflict (store_id, size_id) do update set quantity = excluded.quantity
          returning size_id),
        moved as (
          insert into stock_movements (store_id, product_id, size_id, kind, delta, quantity_after, allocation_id, actor_id, actor_name)
          select p.store_id, ${input.productId}::uuid, p.size_id, 'allocation', p.qty,
            case when p.size_id is null then coalesce(p.cur_q, 0) + p.qty else coalesce(p.size_q, 0) + p.qty end, (select id from hdr), ${A}::text, ${actor.name}
          from plan p
          returning delta),
        totals as (
          -- A sized colorway is the sum of its size rows after the send, whatever number it held before; the balancing movement keeps the cache equal to the ledger.
          select p.store_id, sum(p.qty)::int as d, max(p.cur_q) as cur_q,
                 case when bool_or(p.size_id is not null)
                   then (coalesce((select sum(ss.quantity) from store_size_stock ss where ss.store_id = p.store_id and ss.product_id = ${input.productId}::uuid
                          and ss.size_id not in (select q.size_id from plan q where q.store_id = p.store_id and q.size_id is not null)), 0)
                         + sum(coalesce(p.size_q, 0) + p.qty))::int
                   else coalesce(max(p.cur_q), 0) + sum(p.qty)::int end as after
          from plan p group by p.store_id),
        settled as (
          insert into stock_movements (store_id, product_id, size_id, kind, delta, quantity_after, allocation_id, actor_id, actor_name)
          select t.store_id, ${input.productId}::uuid, null, 'allocation', t.after - coalesce(t.cur_q, 0) - t.d, t.after, (select id from hdr), ${A}::text, ${actor.name}
          from totals t where t.after - coalesce(t.cur_q, 0) - t.d <> 0
          returning delta),
        bumped as (
          update store_products sp set quantity = t.after
          from totals t where sp.store_id = t.store_id and sp.product_id = ${input.productId}::uuid
          returning sp.store_id),
        hdr_named as (select h.*, ${target.name}::text as target_name, ${label}::text as product_name from hdr h),
        logged as (${logCompanyEvent(
          actor.companyId,
          { userId: actor.userId, name: actor.name },
          "stock_sent",
          "hdr_named",
          sql`jsonb_build_object('product', r.product_name, 'target', r.target_name, 'reached', r.stores_reached, 'skipped', r.stores_skipped)`,
        )})
        select (select id from hdr) as allocation_id, (select n from reached) as reached, (select count(*)::int from skipped) as skipped,
          (select coalesce(json_agg(name order by name), '[]'::json) from skipped) as names,
          (select coalesce(sum(delta), 0)::int from moved) as units`),
    ]);
    const row = one<{ allocation_id: string | null; reached: number; skipped: number; names: string[]; units: number }>(done);
    if (row.reached === 0) return { status: "none-carry", skipped: row.skipped, skippedNames: row.names };
    if (row.allocation_id) return { status: "sent", allocationId: row.allocation_id, reached: row.reached, skipped: row.skipped, skippedNames: row.names, units: row.units, replayed: false };
    return await replay(actor.companyId, input.requestId);
  } catch (error) {
    const reason = (error as { cause?: Error }).cause?.message ?? (error as Error).message;
    if (/store_products_quantity|store_size_stock_quantity/.test(reason)) return invalid("That would put more than 99,999 of a product in a store.");
    throw error;
  }
}

/** The first send's numbers, for a request id that was sent before. */
async function replay(companyId: string, requestId: string): Promise<SendOutcome> {
  const res = await db.execute(sql`
    select a.id, a.stores_reached, a.stores_skipped, coalesce((a.by_volume ->> 'units')::int, ${movementUnitsOf}) as units
    from stock_allocations a where a.request_id = ${requestId}::uuid and a.company_id = ${companyId}`);
  const first = res.rows[0] as { id: string; stores_reached: number; stores_skipped: number; units: number } | undefined;
  if (!first) return { status: "not-found" };
  return { status: "sent", allocationId: first.id, reached: first.stores_reached, skipped: first.stores_skipped, skippedNames: [], units: first.units, replayed: true };
}

/** A volume group in the numbers that isn't one of the company's. */
async function groupProblem(companyId: string, wants: Want[]): Promise<string | null> {
  const ids = [...new Set(wants.map((w) => w.gkey).filter((k) => k !== "all" && k !== "none"))];
  if (ids.length === 0) return null;
  const found = await db.select({ id: volumeGroups.id }).from(volumeGroups).where(and(eq(volumeGroups.companyId, companyId), inArray(volumeGroups.id, ids)));
  return found.length === ids.length ? null : "That volume group isn't one of this company's.";
}
