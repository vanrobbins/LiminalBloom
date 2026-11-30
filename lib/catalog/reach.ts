// Where a product is placed: the places that point at its carried rows (0.7.3 spec §2.4), counted for the
// confirms of Stop carrying and Force delete and for the "placed anywhere?" refusals. Read as the owner; the
// caller has already decided which store or product it may ask about (session store or company guard).

import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustmentChanges, planogramAdjustments, planogramPlacements, productLocations } from "@/db/schema";

export type Reach = { stores: number; planograms: number; locations: number };

/** `scope` narrows to one store (Stop carrying) or is empty (every store); `products` is a SQL list of product ids. */
async function reachOf(products: SQL, storeId: string | null): Promise<Reach> {
  const only = (column: string) => (storeId === null ? sql`true` : sql`${sql.raw(column)} = ${storeId}`);
  const result = await db.execute(sql`
    with loc as (select store_id from ${productLocations} where product_id in ${products} and ${only("store_id")}),
    pl as (select store_id, planogram_id from ${planogramPlacements} where product_id in ${products} and ${only("store_id")}),
    ch as (
      select c.store_id, a.planogram_id from ${planogramAdjustmentChanges} c join ${planogramAdjustments} a on a.id = c.adjustment_id
      where (c.target_product_id in ${products} or c.replacement_product_id in ${products}) and ${only("c.store_id")})
    select
      (select count(*)::int from (select store_id from loc union select store_id from pl union select store_id from ch) s) as stores,
      (select count(*)::int from (select planogram_id from pl union select planogram_id from ch) p) as planograms,
      (select count(*)::int from loc) as locations`);
  const row = result.rows[0] as Reach;
  return { stores: row.stores, planograms: row.planograms, locations: row.locations };
}

/** One product's places in every store of its catalog. */
export function productReach(productId: string): Promise<Reach> {
  return reachOf(sql`(${productId}::uuid)`, null);
}

/** One product's places in one store. */
export function productReachInStore(storeId: string, productId: string): Promise<Reach> {
  return reachOf(sql`(${productId}::uuid)`, storeId);
}

/** The places of every product in a category, in every store. */
export function categoryReach(categoryId: string): Promise<Reach> {
  return reachOf(sql`(select id from products where category_id = ${categoryId}::uuid)`, null);
}
