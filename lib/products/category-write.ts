// Category writes (spec §5.3), on the same rules as lib/products/write.ts: one
// store-scoped batch, every update or delete guarded by the version the form read.

import "server-only";

import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  planogramAdjustmentChanges,
  planogramPlacements,
  productCategories,
  productLocations,
  products,
} from "@/db/schema";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { catalogIdFor } from "@/lib/db/with-catalog";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";

import type { CategoryInput } from "./schemas";
import { dropEmptyStyles } from "./style-guards";
import { attempt, guarded, standaloneOnly, type SaveOutcome } from "./write";

export type DeleteCategoryOutcome =
  | { status: "saved"; imagePaths: string[] }
  | { status: "conflict" }
  | { status: "count-changed"; count: number }
  | { status: "set-by-company"; company: string };

export const categoryWhere = (catalogId: string, id: string, version: number) =>
  and(eq(productCategories.id, id), eq(productCategories.catalogId, catalogId), eq(productCategories.version, version));

export function createCategory(storeId: string, input: CategoryInput): Promise<SaveOutcome<{ id: string }>> {
  return standaloneOnly(storeId, () => attempt(async () => {
    const catalogId = await catalogIdFor(storeId);
    const [rows] = await withStore(storeId, [
      db.insert(productCategories).values({ catalogId, ...input }).returning({ id: productCategories.id }),
    ] as const);
    return { status: "saved" as const, id: rows[0].id };
  }));
}

export function updateCategory(storeId: string, id: string, expectedVersion: number, input: CategoryInput): Promise<SaveOutcome> {
  return standaloneOnly(storeId, () => attempt(async () => {
    const catalogId = await catalogIdFor(storeId);
    await withStore(storeId, [
      guarded(
        db
          .update(productCategories)
          .set({ ...input, version: sql`${productCategories.version} + 1`, updatedAt: new Date() })
          .where(categoryWhere(catalogId, id, expectedVersion))
          .returning({ id: productCategories.id }),
        "category",
      ),
    ]);
    return { status: "saved" as const };
  }));
}

export async function deleteCategory(
  storeId: string,
  id: string,
  expectedVersion: number,
  expectedCount: number,
): Promise<DeleteCategoryOutcome> {
  const company = await companyOfStoreCatalog(storeId);
  if (company !== null) return { status: "set-by-company", company };
  const catalogId = await catalogIdFor(storeId);
  // The category's products, for the places that point at their carried rows (restrict) and go first.
  const inCategory = db.select({ id: products.id }).from(products).where(and(eq(products.catalogId, catalogId), eq(products.categoryId, id)));
  try {
    const [images] = await withStore(storeId, [
      db
        .select({ path: products.imagePath })
        .from(products)
        .where(and(eq(products.catalogId, catalogId), eq(products.categoryId, id), isNotNull(products.imagePath))),
      // Standalone only: a company category is refused while placed (lib/catalog/delete.ts); here the places go as the old cascade took them.
      db.delete(productLocations).where(and(eq(productLocations.storeId, storeId), inArray(productLocations.productId, inCategory))),
      db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), inArray(planogramPlacements.productId, inCategory))),
      db
        .delete(planogramAdjustmentChanges)
        .where(
          and(
            eq(planogramAdjustmentChanges.storeId, storeId),
            or(inArray(planogramAdjustmentChanges.targetProductId, inCategory), inArray(planogramAdjustmentChanges.replacementProductId, inCategory)),
          ),
        ),
      // The count the dialog showed must still be true, or more would go than the person agreed to.
      guarded(
        db
          .delete(productCategories)
          .where(
            and(
              categoryWhere(catalogId, id, expectedVersion),
              sql`(select count(*) from ${products} where ${products.categoryId} = ${id}) = ${expectedCount}`,
            ),
          )
          .returning({ id: productCategories.id }),
        "category",
      ),
      dropEmptyStyles(catalogId),
    ] as const);
    return { status: "saved", imagePaths: images.flatMap((r) => (r.path ? [r.path] : [])) };
  } catch (error) {
    if (conflictLabel(error) === null) throw error;
    const [rows] = await withStore(storeId, [
      db
        .select({
          version: productCategories.version,
          count: sql<number>`(select count(*)::int from ${products} where ${products.categoryId} = ${id})`,
        })
        .from(productCategories)
        .where(and(eq(productCategories.id, id), eq(productCategories.catalogId, catalogId))),
    ] as const);
    const current = rows[0];
    if (!current || current.version !== expectedVersion) return { status: "conflict" };
    return { status: "count-changed", count: current.count };
  }
}
