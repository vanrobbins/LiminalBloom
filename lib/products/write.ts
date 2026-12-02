// The product library's product writes (spec §5.2; categories are in
// category-write.ts). Each runs as one store-scoped batch, and every update or
// delete is guarded by the version the form read: if another device saved
// first, the guard matches nothing, layout_assert raises, and the whole batch
// rolls back, so nothing is half-written.

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, or, sql, type SQLWrapper } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import {
  planogramAdjustmentChanges,
  planogramPlacements,
  productCategories,
  productFootprints,
  productLocations,
  products,
  storeProducts,
} from "@/db/schema";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { catalogIdFor } from "@/lib/db/with-catalog";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";
import type { ProductStatus } from "@/lib/product-status";

import { databaseError } from "./errors";
import { PRESENTATIONS } from "./footprint";
import type { ProductInput } from "./schemas";
import { dropEmptyStyles, STYLE_CATEGORY_LABEL, styleCategoryAssert } from "./style-guards";

export type Refusal =
  | { status: "conflict" }
  | { status: "duplicate"; field: "name" | "styleNumber" | "sku" | "label" }
  | { status: "not-found" }
  // A colorway's category differs from the rest of its style (0.7.4 spec §12.1).
  | { status: "style-category" }
  // A company store does not edit definitions: the company's catalog does (0.7.3 spec §4.1).
  | { status: "set-by-company"; company: string };

export type SaveOutcome<T extends object = object> = ({ status: "saved" } & T) | Refusal;

type Statements = [BatchItem<"pg">, ...BatchItem<"pg">[]];

// Drizzle already wraps an interpolated builder in parentheses (lib/layout/write.ts).
export function guarded(query: SQLWrapper, label: string): BatchItem<"pg"> {
  return db.execute(sql`with changed as ${query} select layout_assert((select count(*) from changed) = 1, ${label})`);
}

/** A refusal the person can act on, or null for a real failure to rethrow. */
function refusal(error: unknown): Refusal | null {
  const label = conflictLabel(error);
  if (label === STYLE_CATEGORY_LABEL) return { status: "style-category" };
  if (label !== null) return { status: "conflict" };
  const failure = databaseError(error);
  if (failure?.code === "23505" && (failure.constraint === "products_style_unique" || failure.constraint === "product_styles_number_unique")) return { status: "duplicate", field: "styleNumber" };
  if (failure?.code === "23505" && failure.constraint === "product_sizes_sku_unique") return { status: "duplicate", field: "sku" };
  if (failure?.code === "23505" && failure.constraint === "product_sizes_label_unique") return { status: "duplicate", field: "label" };
  if (failure?.code === "23505" && failure.constraint === "product_categories_name_unique") return { status: "duplicate", field: "name" };
  // A foreign key: the category is not this store's, or is gone.
  if (failure?.code === "23503") return { status: "not-found" };
  return null;
}

export async function attempt<T extends object>(run: () => Promise<{ status: "saved" } & T>): Promise<SaveOutcome<T>> {
  try {
    return await run();
  } catch (error) {
    const refused = refusal(error);
    if (refused) return refused;
    throw error;
  }
}

/**
 * A standalone store edits its own catalog; a company store's definitions belong to the company. A
 * `company.catalog` holder's edit comes back as "set-by-company" here and is redone by the action through
 * withCatalog (lib/catalog/write.ts, via catalogEditableFromStore), never through a store write.
 */
export async function standaloneOnly<T extends object>(storeId: string, run: () => Promise<SaveOutcome<T>>): Promise<SaveOutcome<T>> {
  const company = await companyOfStoreCatalog(storeId);
  return company === null ? run() : { status: "set-by-company", company };
}

// A product is found by its catalog (the store's own, from store_catalogs, never the request).
export const productWhere = (catalogId: string, id: string, version: number) =>
  and(eq(products.id, id), eq(products.catalogId, catalogId), eq(products.version, version));

const carriedWhere = (storeId: string, id: string) => and(eq(storeProducts.storeId, storeId), eq(storeProducts.productId, id));

export const productRow = (input: ProductInput) => ({
  name: input.name,
  styleNumber: input.styleNumber,
  brand: input.brand,
  categoryId: input.categoryId,
  color: input.color,
  // Null inherits the category's (Week 6.5 spec §3.4).
  sizeRange: input.sizeRange,
  swatch: input.swatch,
  texture: input.texture,
  priceCents: input.priceCents,
});

/**
 * A product's own space, stored only where it differs from its category's
 * (Week 6.5 spec §3.2): the insert reads the category in the same statement,
 * so numbers that match it store nothing, whatever the form sent.
 */
export function overrideInserts(catalogId: string, productId: string, categoryId: string, overrides: ProductInput["overrides"]): BatchItem<"pg">[] {
  return PRESENTATIONS.flatMap((presentation) => {
    const f = overrides[presentation];
    if (!f) return [];
    const [columns, rows] =
      presentation === "side_hung"
        ? [productCategories.sideHungColumns, productCategories.sideHungRows]
        : presentation === "face_out"
          ? [productCategories.faceOutColumns, productCategories.faceOutRows]
          : [productCategories.foldedColumns, productCategories.foldedRows];
    return [
      db.execute(sql`
        insert into ${productFootprints} (catalog_id, product_id, presentation, grid_columns, grid_rows)
        select ${catalogId}, ${productId}, ${presentation}, ${f.columns}, ${f.rows}
        from ${productCategories}
        where ${productCategories.id} = ${categoryId} and ${productCategories.catalogId} = ${catalogId}
          and not (${columns} = ${f.columns} and ${rows} = ${f.rows})`),
    ];
  });
}

export function createProduct(storeId: string, input: ProductInput): Promise<SaveOutcome<{ id: string }>> {
  return standaloneOnly(storeId, () => attempt(async () => {
    // Made here so the overrides can go in the same batch as the product.
    const id = randomUUID();
    const catalogId = await catalogIdFor(storeId);
    const statements: Statements = [
      db.insert(products).values({ id, catalogId, ...productRow(input) }),
      // The store carries what it creates, in the status the form chose.
      db.insert(storeProducts).values({ storeId, catalogId, productId: id, status: input.status }),
      ...overrideInserts(catalogId, id, input.categoryId, input.overrides),
    ];
    await withStore(storeId, statements);
    return { status: "saved" as const, id };
  }));
}

export function updateProduct(storeId: string, id: string, expectedVersion: number, input: ProductInput): Promise<SaveOutcome> {
  return standaloneOnly(storeId, () => attempt(async () => {
    const catalogId = await catalogIdFor(storeId);
    const statements: Statements = [
      guarded(
        db
          .update(products)
          .set({ ...productRow(input), version: sql`${products.version} + 1`, updatedAt: new Date() })
          .where(productWhere(catalogId, id, expectedVersion))
          .returning({ id: products.id }),
        "product",
      ),
      styleCategoryAssert(id),
      // The form's status is this store's own; its version moves only when the status does.
      db
        .update(storeProducts)
        .set({
          status: input.status,
          version: sql`case when ${storeProducts.status} = ${input.status} then ${storeProducts.version} else ${storeProducts.version} + 1 end`,
          updatedAt: sql`case when ${storeProducts.status} = ${input.status} then ${storeProducts.updatedAt} else now() end`,
        })
        .where(carriedWhere(storeId, id)),
      db.delete(productFootprints).where(eq(productFootprints.productId, id)),
      ...overrideInserts(catalogId, id, input.categoryId, input.overrides),
    ];
    await withStore(storeId, statements);
    return { status: "saved" as const };
  }));
}

export function deleteProduct(storeId: string, id: string, expectedVersion: number): Promise<SaveOutcome<{ imagePath: string | null }>> {
  return standaloneOnly(storeId, () => attempt(async () => {
    const catalogId = await catalogIdFor(storeId);
    // Standalone only: a company's delete (placed refusal, force delete) is lib/catalog/delete.ts.
    // Places point at the carried row with restrict, so they go first, as the old cascade took them (same batch: a stale version rolls them back).
    const [images] = await withStore(storeId, [
      db.select({ path: products.imagePath }).from(products).where(and(eq(products.id, id), eq(products.catalogId, catalogId))),
      db.delete(productLocations).where(and(eq(productLocations.storeId, storeId), eq(productLocations.productId, id))),
      db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.productId, id))),
      db
        .delete(planogramAdjustmentChanges)
        .where(
          and(
            eq(planogramAdjustmentChanges.storeId, storeId),
            or(eq(planogramAdjustmentChanges.targetProductId, id), eq(planogramAdjustmentChanges.replacementProductId, id)),
          ),
        ),
      guarded(db.delete(products).where(productWhere(catalogId, id, expectedVersion)).returning({ id: products.id }), "product"),
      dropEmptyStyles(catalogId),
    ] as const);
    return { status: "saved" as const, imagePath: images[0]?.path ?? null };
  }));
}

/** A product's status as the database holds it now, or null when this store has no such product. */
export async function productStatus(storeId: string, id: string): Promise<ProductStatus | null> {
  const [rows] = await withStore(storeId, [
    db.select({ status: storeProducts.status }).from(storeProducts).where(carriedWhere(storeId, id)),
  ] as const);
  return rows[0]?.status ?? null;
}

/** The carried row's status and version as the database holds them now, or null when this store has no such product. */
export async function productStatusRow(storeId: string, id: string): Promise<{ status: ProductStatus; version: number } | null> {
  const [rows] = await withStore(storeId, [
    db.select({ status: storeProducts.status, version: storeProducts.version }).from(storeProducts).where(carriedWhere(storeId, id)),
  ] as const);
  return rows[0] ?? null;
}

/**
 * `expectedVersion` is the carried row's (store_products.version), not the product's.
 * `from` is the status the caller read (and checked the person's switch against); the write
 * matches only while the product still has it, so a change in between is a conflict, not a
 * write the check never saw.
 */
export function setProductStatus(
  storeId: string,
  id: string,
  expectedVersion: number,
  from: ProductStatus,
  status: ProductStatus,
): Promise<SaveOutcome<{ version: number }>> {
  return attempt(async () => {
    await withStore(storeId, [
      guarded(
        db
          .update(storeProducts)
          .set({ status, version: sql`${storeProducts.version} + 1`, updatedAt: new Date() })
          .where(and(carriedWhere(storeId, id), eq(storeProducts.version, expectedVersion), eq(storeProducts.status, from)))
          .returning({ productId: storeProducts.productId }),
        "product",
      ),
    ]);
    return { status: "saved" as const, version: expectedVersion + 1 };
  });
}

/**
 * The image is not a form field, so it does not bump the version: an edit form
 * left open while a photo uploads can still save. It does move `updated_at`, so
 * "Recently updated" on Products is honest (Week 6.5 spec §2.3).
 */
export async function setProductImage(storeId: string, id: string, path: string): Promise<SaveOutcome<{ previous: string | null }>> {
  // The image is part of the definition: a company store's goes through lib/catalog/write.ts (setCatalogProductImage), never here.
  const outcome = await standaloneOnly(storeId, () => attempt(async () => {
    const [previous] = await withStore(storeId, [
      db
        .select({ path: products.imagePath })
        .from(products)
        .innerJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId)))
        .where(eq(products.id, id)),
      guarded(
        db
          .update(products)
          .set({ imagePath: path, updatedAt: new Date() })
          .where(and(eq(products.id, id), sql`exists (select 1 from ${storeProducts} where ${storeProducts.productId} = ${products.id} and ${storeProducts.storeId} = ${storeId})`))
          .returning({ id: products.id }),
        "product",
      ),
    ] as const);
    return { status: "saved" as const, previous: previous[0]?.path ?? null };
  }));
  // No row to guard means no such product here: say so rather than "conflict".
  return outcome.status === "conflict" ? { status: "not-found" } : outcome;
}
