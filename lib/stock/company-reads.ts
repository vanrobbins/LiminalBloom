// What a company person with `company.stock` reads about stock (0.7.4 spec §3.5, §5.4, §6): a product's stock in each
// store that carries it, and the sends of it. Run as the table owner after the company guard; `catalogId` comes from the
// guard. `regionId` is null for a company-wide reader and a regional manager's region otherwise ("" for a manager with
// no region reads nothing), so the region filter is in every statement, never in the screen.

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { products } from "@/db/schema";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

export type StoreSizeStock = { sizeId: string; label: string; quantity: number | null };
export type StoreStockRow = {
  storeId: string;
  storeName: string;
  regionName: string | null;
  /** The colorway's number; null is "No log yet". */
  onHand: number | null;
  /** Units sold last week by the store's own log (its time zone's last full week); null when the log didn't say. */
  soldLastWeek: number | null;
  /** Did the store send a current log for last week? */
  loggedLastWeek: boolean;
  sizes: StoreSizeStock[];
};
export type ProductStock = {
  stores: StoreStockRow[];
  totals: { onHand: number; sold: number; stores: number; withoutLastWeek: number };
};

/** Is the product one of this catalog's? A product id from another catalog reads as not found, never as empty lists. */
export async function productInCatalog(catalogId: string, productId: string): Promise<boolean> {
  const [row] = await db.select({ id: products.id }).from(products).where(and(eq(products.catalogId, catalogId), eq(products.id, productId)));
  return row !== undefined;
}

/** Region filter as SQL: a region's stores only, or everyone's. */
const inRegion = (regionId: string | null) => (regionId === null ? sql`true` : sql`prof.region_id::text = ${regionId}`);

/** Every store of the company's catalog that carries the product, with its number and last week's sold, by store name. */
export async function productStockByStore(catalogId: string, productId: string, regionId: string | null): Promise<ProductStock> {
  if (regionId === "") return { stores: [], totals: { onHand: 0, sold: 0, stores: 0, withoutLastWeek: 0 } };
  const [rows, sizeRows] = await db.batch([
    db.execute(sql`
      select sp.store_id, o.name as store_name, r.name as region_name, sp.quantity as on_hand,
        exists (select 1 from stock_reports rp where rp.store_id = sp.store_id and rp.state = 'current' and rp.week_start = wk.week) as logged,
        (select sum(l.sold)::int from stock_reports rp join stock_report_lines l on l.report_id = rp.id
          where rp.store_id = sp.store_id and rp.state = 'current' and rp.week_start = wk.week and l.product_id = sp.product_id) as sold
      from store_products sp
      join store_profiles prof on prof.store_id = sp.store_id
      join organization o on o.id = sp.store_id
      left join regions r on r.id = prof.region_id
      left join store_settings ss on ss.store_id = sp.store_id
      cross join lateral (select (date_trunc('week', now() at time zone coalesce(ss.timezone, ${DEFAULT_TIMEZONE}))::date - 7) as week) wk
      where sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${productId}::uuid and ${inRegion(regionId)}
      order by o.name, sp.store_id`),
    db.execute(sql`
      select z.store_id, z.size_id, ps.label, z.quantity
      from store_size_stock z
      join product_sizes ps on ps.id = z.size_id
      join store_profiles prof on prof.store_id = z.store_id
      where z.product_id = ${productId}::uuid and ps.catalog_id = ${catalogId}::uuid and ${inRegion(regionId)}
      order by ps.position, ps.label`),
  ]);
  const sizes = new Map<string, StoreSizeStock[]>();
  for (const r of sizeRows.rows as { store_id: string; size_id: string; label: string; quantity: number | null }[]) {
    sizes.set(r.store_id, [...(sizes.get(r.store_id) ?? []), { sizeId: r.size_id, label: r.label, quantity: r.quantity }]);
  }
  const stores = (rows.rows as { store_id: string; store_name: string; region_name: string | null; on_hand: number | null; logged: boolean; sold: number | null }[]).map(
    (r): StoreStockRow => ({ storeId: r.store_id, storeName: r.store_name, regionName: r.region_name, onHand: r.on_hand, soldLastWeek: r.sold, loggedLastWeek: r.logged, sizes: sizes.get(r.store_id) ?? [] }),
  );
  return {
    stores,
    totals: {
      onHand: stores.reduce((n, s) => n + (s.onHand ?? 0), 0),
      sold: stores.reduce((n, s) => n + (s.soldLastWeek ?? 0), 0),
      stores: stores.length,
      withoutLastWeek: stores.filter((s) => !s.loggedLastWeek).length,
    },
  };
}

export type SentRow = {
  id: string;
  createdAt: Date;
  targetKind: "store" | "all" | "region" | "volume" | "climate";
  targetName: string;
  quantityPerStore: number | null;
  byVolume: Record<string, unknown> | null;
  storesReached: number;
  storesSkipped: number;
  actorName: string;
  /** Units moved in all (a regional manager sees the units that reached their region). */
  units: number;
};

/**
 * A send's movements leave out the balancing movement written when a sized colorway's number is settled to its sizes:
 * a size-null movement counts only when the same allocation has no size-level movements (a plain send of a product that
 * only got sizes later keeps its units).
 */
export const countsAsSent = (movement: string) =>
  sql.raw(`(${movement}.size_id is not null or not exists (select 1 from stock_movements y where y.allocation_id = a.id and y.size_id is not null))`);

/** Units a send moved, read from the surviving movements (older rows, and a regional manager's own stores). */
export const movementUnitsOf = sql`(select coalesce(sum(m.delta), 0)::int from stock_movements m where m.allocation_id = a.id and ${countsAsSent("m")})`;

/**
 * A product's sends, newest first (last 20). The company-side record is the header, so a company-wide reader still sees a
 * send after its stores stopped carrying the product (left join) with the units written at send time (`by_volume.units`,
 * or the "same number" header; older rows fall back to the movements). A regional manager sees the sends that reached a
 * store of their region, or whose target covers it, counted for that region's stores that still hold the movements.
 */
export async function sentHistory(catalogId: string, productId: string, regionId: string | null, limit = 20): Promise<SentRow[]> {
  if (regionId === "") return [];
  const own = regionId === null;
  const kept = sql`sum(m.delta) filter (where ${countsAsSent("m")}${own ? sql`` : sql` and prof.store_id is not null`})`;
  const units = own
    ? sql`case when a.by_volume ->> 'units' is not null then (a.by_volume ->> 'units')::int
        when a.quantity_per_store is not null then a.quantity_per_store * a.stores_reached
        when jsonb_typeof(a.by_volume -> 'all') = 'object'
          then (select coalesce(sum(e.value::int), 0) from jsonb_each_text(a.by_volume -> 'all') e) * a.stores_reached
        else coalesce(${kept}, 0) end::int`
    : sql`coalesce(${kept}, 0)::int`;
  // The regional manager's view keeps a send whose retained movements are gone when its target still covers their region.
  const covers = sql`prof.store_id is not null or a.target_kind = 'all' or (a.target_kind = 'region' and a.target_id = ${regionId})
    or (a.target_kind = 'store' and exists (select 1 from store_profiles tp where tp.store_id = a.target_id and tp.region_id::text = ${regionId}))`;
  const res = await db.execute(sql`
    select a.id, a.created_at, a.target_kind,
      ${own ? sql`a.target_name` : sql`case when a.target_kind = 'all' then coalesce((select r.name from regions r where r.id = ${regionId}), a.target_name) else a.target_name end as target_name`},
      a.quantity_per_store, a.by_volume, a.actor_name,
      ${own ? sql`a.stores_reached, a.stores_skipped` : sql`count(distinct prof.store_id)::int as stores_reached, 0 as stores_skipped`},
      ${units} as units
    from stock_allocations a
    left join stock_movements m on m.allocation_id = a.id
    ${own ? sql`` : sql`left join store_profiles prof on prof.store_id = m.store_id and prof.region_id::text = ${regionId}`}
    where a.catalog_id = ${catalogId}::uuid and a.product_id = ${productId}::uuid
    group by a.id
    ${own ? sql`` : sql`having bool_or(${covers})`}
    order by a.created_at desc, a.id desc
    limit ${limit}`);
  return (res.rows as Record<string, unknown>[]).map(
    (r): SentRow => ({
      id: r.id as string,
      createdAt: new Date(r.created_at as string),
      targetKind: r.target_kind as SentRow["targetKind"],
      targetName: r.target_name as string,
      quantityPerStore: r.quantity_per_store as number | null,
      byVolume: r.by_volume as Record<string, unknown> | null,
      storesReached: r.stores_reached as number,
      storesSkipped: r.stores_skipped as number,
      actorName: r.actor_name as string,
      units: r.units as number,
    }),
  );
}
