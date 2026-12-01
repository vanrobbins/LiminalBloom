// A company's product and category deletes (0.7.3 spec §2.4, §4.2). `catalogId` and the actor come from the
// company guard, never a request. A plain delete and a category delete never remove places: they are refused
// while anything is placed, in any store. Force delete removes the product's places in every store, then the
// product, and records one company event, all in one batch. Unplaced carried rows go with the product (cascade).

import "server-only";

import { and, eq, isNotNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustmentChanges, planogramPlacements, productCategories, productLocations, products, storeProducts } from "@/db/schema";
import { logCompanyEvent, type CompanyActor } from "@/lib/companies/events";
import { withCatalog } from "@/lib/db/with-catalog";
import { conflictLabel } from "@/lib/layout/save";
import { isRestrictViolation } from "@/lib/products/errors";
import { deleteImagesQuietly } from "@/lib/products/images";
import { categoryWhere } from "@/lib/products/category-write";
import { dropEmptyStyles } from "@/lib/products/style-guards";
import { guarded, productWhere } from "@/lib/products/write";

import { categoryReach, productReach, type Reach } from "./reach";

const stores = (n: number) => `${n} ${n === 1 ? "store" : "stores"}`;

export const placedProductText = (n: number) => `Placed in ${stores(n)}. Stores must stop carrying it first, or use Force delete.`;
export const placedCategoryText = (n: number) =>
  `Products in this category are placed in ${stores(n)}. Stores must stop carrying them first, or use Force delete on each product.`;
const isRestrict = isRestrictViolation;
export const nameMismatchText = "That is not the product's name. Type it exactly to force delete.";

export type DeleteProductOutcome =
  | { status: "saved"; imagePath: string | null }
  | { status: "placed"; stores: number; message: string }
  | { status: "conflict" }
  | { status: "not-found" };

/**
 * The stores' own images (store_products.image_override) of these products: the carried rows go with the product by cascade, and
 * their files must go too (spec §5). Read before the delete (the rows are gone after) and deleted once it has committed, quietly.
 */
const overridesOf = async (where: SQL | undefined) =>
  (await db.select({ path: storeProducts.imageOverride }).from(storeProducts).innerJoin(products, eq(products.id, storeProducts.productId)).where(and(isNotNull(storeProducts.imageOverride), where))).flatMap((r) => (r.path ? [r.path] : []));

/** The product as this catalog holds it now (the catalog filter is what keeps another company's id a miss). */
async function catalogProduct(catalogId: string, id: string) {
  const [row] = await db
    .select({ id: products.id, name: products.name, styleNumber: products.styleNumber, version: products.version, imagePath: products.imagePath })
    .from(products)
    .where(and(eq(products.id, id), eq(products.catalogId, catalogId)));
  return row ?? null;
}

/** Plain delete: refused while any store has the product placed. */
export async function deleteCatalogProduct(catalogId: string, id: string, expectedVersion: number): Promise<DeleteProductOutcome> {
  const product = await catalogProduct(catalogId, id);
  if (!product) return { status: "not-found" };
  const reach = await productReach(id);
  if (reach.stores > 0) return { status: "placed", stores: reach.stores, message: placedProductText(reach.stores) };
  const overrides = await overridesOf(eq(products.id, id));
  try {
    await withCatalog(catalogId, [guarded(db.delete(products).where(productWhere(catalogId, id, expectedVersion)).returning({ id: products.id }), "product"), dropEmptyStyles(catalogId)]);
  } catch (error) {
    if (isRestrict(error)) {
      // Placed since the reach was read: say so, as the first check would have.
      const now = await productReach(id);
      return now.stores > 0 ? { status: "placed", stores: now.stores, message: placedProductText(now.stores) } : { status: "conflict" };
    }
    if (conflictLabel(error) === null) throw error;
    return { status: "conflict" };
  }
  await deleteImagesQuietly(overrides);
  return { status: "saved", imagePath: product.imagePath };
}

/** What Force delete will take with it, for its confirm ("Placed in 3 stores: removes it from 5 planograms and 2 maps"). */
export async function forceDeleteReach(catalogId: string, id: string): Promise<(Reach & { name: string }) | null> {
  const product = await catalogProduct(catalogId, id);
  return product ? { ...(await productReach(id)), name: product.name } : null;
}

export type ForceDeleteOutcome =
  | { status: "saved"; imagePath: string | null; reach: Reach }
  | { status: "name-mismatch"; message: string }
  | { status: "conflict" }
  | { status: "not-found" };

/**
 * Removes the product's places in every store, then the product, and logs one company event. The places go
 * by the product's id, which belongs to this catalog alone (checked by the final, version-guarded delete: a
 * product not in the catalog, or at another version, raises and rolls the whole batch back).
 */
export async function forceDeleteCatalogProduct(
  scope: { companyId: string; catalogId: string; actor: CompanyActor },
  id: string,
  expectedVersion: number,
  typedName: string,
): Promise<ForceDeleteOutcome> {
  const product = await catalogProduct(scope.catalogId, id);
  if (!product) return { status: "not-found" };
  if (typedName.trim().toLowerCase() !== product.name.trim().toLowerCase()) return { status: "name-mismatch", message: nameMismatchText };
  if (product.version !== expectedVersion) return { status: "conflict" };
  // A place made after the batch's own deletes makes the product delete fail on the restrict key: read again and redo, once, which removes the new place too.
  for (let tries = 0; tries < 2; tries++) {
    const reach = await productReach(id);
    const overrides = await overridesOf(eq(products.id, id));
    try {
      await db.batch([
        db.delete(productLocations).where(eq(productLocations.productId, id)),
        db.delete(planogramPlacements).where(eq(planogramPlacements.productId, id)),
        db
          .delete(planogramAdjustmentChanges)
          .where(or(eq(planogramAdjustmentChanges.targetProductId, id), eq(planogramAdjustmentChanges.replacementProductId, id))),
        db.execute(sql`
          with d as (delete from products where id = ${id}::uuid and catalog_id = ${scope.catalogId}::uuid and version = ${expectedVersion} returning id, name, style_number),
          logged as (${logCompanyEvent(
            scope.companyId,
            scope.actor,
            "product_force_deleted",
            "d",
            sql`jsonb_build_object('product', r.name, 'style', r.style_number, 'stores', ${reach.stores}::int)`,
          )})
          select layout_assert((select count(*) from d) = 1, 'product')`),
        dropEmptyStyles(scope.catalogId),
      ]);
      await deleteImagesQuietly(overrides);
      return { status: "saved", imagePath: product.imagePath, reach };
    } catch (error) {
      if (isRestrict(error)) continue;
      if (conflictLabel(error) === null) throw error;
      return { status: "conflict" };
    }
  }
  return { status: "conflict" };
}

export type DeleteCategoryOutcome =
  | { status: "saved"; imagePaths: string[] }
  | { status: "placed"; stores: number; message: string }
  | { status: "conflict" }
  | { status: "count-changed"; count: number }
  | { status: "not-found" };

/** Company category delete: refused while any of its products is placed anywhere (Van 11-30); otherwise its products and their carried rows go. */
export async function deleteCatalogCategory(
  catalogId: string,
  id: string,
  expectedVersion: number,
  expectedCount: number,
): Promise<DeleteCategoryOutcome> {
  const [category] = await db
    .select({ version: productCategories.version })
    .from(productCategories)
    .where(and(eq(productCategories.id, id), eq(productCategories.catalogId, catalogId)));
  if (!category) return { status: "not-found" };
  const reach = await categoryReach(id);
  if (reach.stores > 0) return { status: "placed", stores: reach.stores, message: placedCategoryText(reach.stores) };
  const overrides = await overridesOf(and(eq(products.catalogId, catalogId), eq(products.categoryId, id)));
  try {
    const [images] = await withCatalog(catalogId, [
      db
        .select({ path: products.imagePath })
        .from(products)
        .where(and(eq(products.catalogId, catalogId), eq(products.categoryId, id), isNotNull(products.imagePath))),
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
    await deleteImagesQuietly(overrides);
    return { status: "saved", imagePaths: images.flatMap((r) => (r.path ? [r.path] : [])) };
  } catch (error) {
    if (isRestrict(error)) {
      const now = await categoryReach(id);
      return now.stores > 0 ? { status: "placed", stores: now.stores, message: placedCategoryText(now.stores) } : { status: "conflict" };
    }
    if (conflictLabel(error) === null) throw error;
    const [current] = await db
      .select({
        version: productCategories.version,
        count: sql<number>`(select count(*)::int from ${products} where ${products.categoryId} = ${id})`,
      })
      .from(productCategories)
      .where(and(eq(productCategories.id, id), eq(productCategories.catalogId, catalogId)));
    if (!current || current.version !== expectedVersion) return { status: "conflict" };
    return { status: "count-changed", count: current.count };
  }
}
