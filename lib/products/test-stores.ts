// Throwaway stores for database tests (like lib/layout/save.test.ts). Rows are
// written as the owner, which row-level security does not restrict, because
// setting up is not what the tests check.

import { randomUUID } from "node:crypto";

import { eq, inArray, or } from "drizzle-orm";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import {
  fixtureFaces,
  catalogs,
  planogramAdjustmentChanges,
  planogramPlacements,
  fixtures,
  productCategories,
  productLocations,
  products,
  stockroomBins,
  storeCatalogs,
  storeProducts,
} from "@/db/schema";
import { giveStoreItsRoles } from "@/lib/access/seed";

const created: string[] = [];

/** A store with its own catalog and its five built-in roles, as the creation hook leaves one; `roles: false` for a test that needs it bare (backfill, first-use seeding). */
export async function makeStore(label: string, { roles = true }: { roles?: boolean } = {}): Promise<string> {
  const id = `test_${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  // One batch (one transaction): a run killed midway leaves no store without its catalog for the 0026 check to trip on.
  const catalogId = randomUUID();
  created.push(id);
  await db.batch([
    db.insert(organization).values({ id, name: `Test store ${label}`, slug: id, createdAt: new Date() }),
    db.insert(catalogs).values({ id: catalogId, storeId: id }),
    db.insert(storeCatalogs).values({ storeId: id, catalogId }),
  ]);
  if (roles) await giveStoreItsRoles(id);
  return id;
}

/** The catalog a store reads. */
export async function catalogOf(storeId: string): Promise<string> {
  const [row] = await db.select({ id: storeCatalogs.catalogId }).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId));
  return row.id;
}

export async function dropStores(): Promise<void> {
  if (created.length === 0) return;
  await db.delete(organization).where(inArray(organization.id, created.splice(0)));
}

export type StoreFixtures = {
  categoryId: string;
  categoryVersion: number;
  productId: string;
  productVersion: number;
  styleNumber: string;
  fixtureId: string;
  faceId: string;
  binId: string;
  locationId: string;
};

/** One of everything: a category, a product on a table's top, and a bin. */
export async function seedStoreFixtures(storeId: string, name = "High-Rise Pant"): Promise<StoreFixtures> {
  const catalogId = await catalogOf(storeId);
  const styleNumber = `HRP-${randomUUID().slice(0, 6)}`;
  const [category] = await db
    .insert(productCategories)
    .values({ catalogId, name: "Pants" })
    .returning({ id: productCategories.id, version: productCategories.version });
  const [product] = await db
    .insert(products)
    .values({ catalogId, name, styleNumber, categoryId: category.id, color: "Black" })
    .returning({ id: products.id, version: products.version });
  await db.insert(storeProducts).values({ storeId, catalogId, productId: product.id });
  const fixtureId = randomUUID();
  await db.insert(fixtures).values({ id: fixtureId, storeId, type: "table", name: "Front table 1", x: 100, y: 100, width: 72, depth: 36 });
  const faceId = randomUUID();
  await db.insert(fixtureFaces).values({ id: faceId, storeId, fixtureId, side: "top", columns: 6, rows: 3 });
  const [bin] = await db.insert(stockroomBins).values({ storeId, code: "B-12" }).returning({ id: stockroomBins.id });
  const [location] = await db
    .insert(productLocations)
    .values({ storeId, productId: product.id, presentation: "folded", faceId, col: 0, row: 0, colSpan: 2, rowSpan: 2 })
    .returning({ id: productLocations.id });
  return {
    categoryId: category.id,
    categoryVersion: category.version,
    productId: product.id,
    productVersion: product.version,
    styleNumber,
    fixtureId,
    faceId,
    binId: bin.id,
    locationId: location.id
  };
}

/**
 * Deletes a product the way a standalone store's app code does since 0.7.3: places point at the carried row with
 * restrict, so its locations, placements and adjustment changes go first (as the old cascade took them).
 */
export async function deleteProductAndPlaces(productId: string): Promise<void> {
  await db.delete(productLocations).where(eq(productLocations.productId, productId));
  await db.delete(planogramPlacements).where(eq(planogramPlacements.productId, productId));
  await db
    .delete(planogramAdjustmentChanges)
    .where(or(eq(planogramAdjustmentChanges.targetProductId, productId), eq(planogramAdjustmentChanges.replacementProductId, productId)));
  await db.delete(products).where(eq(products.id, productId));
}

export async function productCount(storeId: string): Promise<number> {
  return (await db.select({ productId: storeProducts.productId }).from(storeProducts).where(eq(storeProducts.storeId, storeId))).length;
}
