// A company store chooses which of its company's products it carries (0.7.3 spec §4.1): Carry, Carry all
// shown, and Stop carrying. Everything runs through withStore, so row-level security pins the store and
// its catalog; a product of another catalog is simply not visible to the insert.

import "server-only";

import { and, eq, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustmentChanges, planogramPlacements, productLocations, products, storeProducts } from "@/db/schema";
import { productReachInStore, type Reach } from "@/lib/catalog/reach";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { withStore } from "@/lib/db/with-store";

import { isRestrictViolation } from "./errors";

/** The most products one "Carry all shown" takes. */
export const CARRY_ALL_MAX = 500;
export const carryAllTooManyText = `That is more than ${CARRY_ALL_MAX} products. Narrow the filter and try again.`;

export type CarryOutcome = { status: "carried" } | { status: "already" } | { status: "not-found" };
export type CarryAllOutcome = { status: "carried"; count: number } | { status: "too-many"; max: number; message: string };

/** One insert for the products the condition picks (on `p`); the store's catalog comes from store_catalogs, and RLS hides other catalogs' products. */
const carryWhere = (storeId: string, condition: SQL) =>
  db.execute(sql`
    insert into store_products (store_id, catalog_id, product_id, carried_by)
    select ${storeId}, p.catalog_id, p.id, 'store'
    from products p join store_catalogs sc on sc.store_id = ${storeId} and sc.catalog_id = p.catalog_id
    where ${condition}
    on conflict (store_id, product_id) do update set carried_by = 'store' where store_products.carried_by = 'assignment'
    returning product_id`);

const carryRows = (storeId: string, ids: readonly string[]) =>
  carryWhere(storeId, sql`p.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);

export async function carryProduct(storeId: string, productId: string): Promise<CarryOutcome> {
  const [inserted, visible] = await withStore(storeId, [
    carryRows(storeId, [productId]),
    db.select({ id: products.id }).from(products).where(eq(products.id, productId)),
  ] as const);
  if (visible.length === 0) return { status: "not-found" };
  return { status: inserted.rows.length === 1 ? "carried" : "already" };
}

/** One statement for the filtered list's ids; `count` is how many were new. */
export async function carryAll(storeId: string, productIds: readonly string[]): Promise<CarryAllOutcome> {
  const ids = [...new Set(productIds)];
  if (ids.length > CARRY_ALL_MAX) return { status: "too-many", max: CARRY_ALL_MAX, message: carryAllTooManyText };
  if (ids.length === 0) return { status: "carried", count: 0 };
  const [inserted] = await withStore(storeId, [carryRows(storeId, ids)] as const);
  return { status: "carried", count: inserted.rows.length };
}

/** "Carry all 4 colorways": every colorway of the style in one insert; `count` is how many were new. Not-found when none of the style is in this store's catalog. */
export async function carryStyle(storeId: string, styleId: string): Promise<{ status: "carried"; count: number; colorways: number } | { status: "not-found" }> {
  const [inserted, visible] = await withStore(storeId, [
    carryWhere(storeId, sql`p.style_id = ${styleId}::uuid`),
    db.select({ id: products.id }).from(products).where(eq(products.styleId, styleId)),
  ] as const);
  if (visible.length === 0) return { status: "not-found" };
  return { status: "carried", count: inserted.rows.length, colorways: visible.length };
}

/** The company that still assigns this product to the store ('all', or the store's region), or null. */
export async function assignedBy(storeId: string, productId: string): Promise<string | null> {
  const result = await db.execute(sql`
    select c.name from catalog_assignments a
    join store_catalogs sc on sc.store_id = ${storeId} and sc.catalog_id = a.catalog_id
    join catalogs cat on cat.id = a.catalog_id
    join companies c on c.id = cat.company_id
    left join store_profiles sp on sp.store_id = ${storeId}
    where a.product_id = ${productId}::uuid
      and (a.group_kind = 'all' or (a.group_kind = 'region' and a.group_id = sp.region_id))
    limit 1`);
  return (result.rows[0] as { name: string } | undefined)?.name ?? null;
}

export type StopCarryingReach = Omit<Reach, "stores"> & { assignedBy: string | null; hasStock: boolean };

/** What Stop carrying will remove, for its confirm ("Removes it from 2 planograms and 1 location in this store"). */
export async function stopCarryingReach(storeId: string, productId: string): Promise<StopCarryingReach> {
  const [reach, by, stocked] = await Promise.all([
    productReachInStore(storeId, productId),
    assignedBy(storeId, productId),
    db.select({ q: storeProducts.quantity }).from(storeProducts).where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.productId, productId))),
  ]);
  // Stop carrying wipes the store's stock number and history with the row (unlike un-assign, which keeps a row that has stock).
  return { planograms: reach.planograms, locations: reach.locations, assignedBy: by, hasStock: stocked.some((r) => r.q !== null) };
}

export type StopCarryingOutcome =
  | { status: "stopped"; removed: { locations: number; placements: number; changes: number }; assignedBy: string | null; imageOverride: string | null }
  | { status: "not-found" }
  // Placed again while the batch ran, twice over (the restrict key refused).
  | { status: "conflict" }
  | { status: "standalone" };

/**
 * Removes this store's places for the product, then its carried row, in one batch (spec §2.4); other stores
 * are untouched. A standalone store deletes the product instead, so it is refused here.
 */
export async function stopCarrying(storeId: string, productId: string): Promise<StopCarryingOutcome> {
  if ((await companyOfStoreCatalog(storeId)) === null) return { status: "standalone" };
  // A place made between the batch's own statements fails it on the restrict key (23001): the batch is one transaction,
  // so nothing is half-written, and running it again deletes the new place too. Once; a second miss is a conflict.
  let done: Awaited<ReturnType<typeof removeCarried>> | null = null;
  for (let tries = 0; tries < 2 && done === null; tries++) {
    try {
      done = await removeCarried(storeId, productId);
    } catch (error) {
      if (!isRestrictViolation(error)) throw error;
    }
  }
  if (done === null) return { status: "conflict" };
  const [locations, placements, changes, carried] = done;
  if (carried.length === 0) return { status: "not-found" };
  return {
    status: "stopped",
    removed: { locations: locations.length, placements: placements.length, changes: changes.length },
    assignedBy: await assignedBy(storeId, productId),
    // The caller deletes the file once this has committed (spec §5).
    imageOverride: carried[0].imageOverride,
  };
}

const removeCarried = (storeId: string, productId: string) =>
  withStore(storeId, [
    db.delete(productLocations).where(and(eq(productLocations.storeId, storeId), eq(productLocations.productId, productId))).returning({ id: productLocations.id }),
    db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.productId, productId))).returning({ id: planogramPlacements.id }),
    db
      .delete(planogramAdjustmentChanges)
      .where(
        and(
          eq(planogramAdjustmentChanges.storeId, storeId),
          or(eq(planogramAdjustmentChanges.targetProductId, productId), eq(planogramAdjustmentChanges.replacementProductId, productId)),
        ),
      )
      .returning({ id: planogramAdjustmentChanges.id }),
    db.delete(storeProducts).where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.productId, productId))).returning({ id: storeProducts.productId, imageOverride: storeProducts.imageOverride }),
  ] as const);
