// A company's catalog writes (0.7.3 spec §3, §4.2): products and categories, through withCatalog, so a store's
// carried rows are out of reach. `catalogId` comes from the company guard (catalogIdForCompany after
// requireCompanyForAction("company.catalog")), never from a request. Creating a product makes no store_products
// row: stores carry it by assignment or by choice. The form's status field is a per-store fact and is ignored here.
// Footprints are the product's overrides and the category's own columns, written with them.

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import { productCategories, productFootprints, products } from "@/db/schema";
import { withCatalog } from "@/lib/db/with-catalog";
import { categoryWhere } from "@/lib/products/category-write";
import type { CategoryInput, ProductInput } from "@/lib/products/schemas";
import { styleCategoryAssert } from "@/lib/products/style-guards";
import { attempt, guarded, overrideInserts, productRow, productWhere, type SaveOutcome } from "@/lib/products/write";

type Statements = [BatchItem<"pg">, ...BatchItem<"pg">[]];

export function createCatalogProduct(catalogId: string, input: ProductInput): Promise<SaveOutcome<{ id: string }>> {
  return attempt(async () => {
    const id = randomUUID();
    const statements: Statements = [
      db.insert(products).values({ id, catalogId, ...productRow(input) }),
      ...overrideInserts(catalogId, id, input.categoryId, input.overrides),
    ];
    await withCatalog(catalogId, statements);
    return { status: "saved" as const, id };
  });
}

export function updateCatalogProduct(catalogId: string, id: string, expectedVersion: number, input: ProductInput): Promise<SaveOutcome> {
  return attempt(async () => {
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
      db.delete(productFootprints).where(eq(productFootprints.productId, id)),
      ...overrideInserts(catalogId, id, input.categoryId, input.overrides),
    ];
    await withCatalog(catalogId, statements);
    return { status: "saved" as const };
  });
}

export function createCatalogCategory(catalogId: string, input: CategoryInput): Promise<SaveOutcome<{ id: string }>> {
  return attempt(async () => {
    const [rows] = await withCatalog(catalogId, [
      db.insert(productCategories).values({ catalogId, ...input }).returning({ id: productCategories.id }),
    ] as const);
    return { status: "saved" as const, id: rows[0].id };
  });
}

export function updateCatalogCategory(catalogId: string, id: string, expectedVersion: number, input: CategoryInput): Promise<SaveOutcome> {
  return attempt(async () => {
    await withCatalog(catalogId, [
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
  });
}

/**
 * Sets the product's image, returning the one it replaced. A separate statement from the form's save, as for a
 * store (lib/products/write.ts setProductImage), so a form left open while a photo uploads can still save. A
 * product not in this catalog finds nothing and is "not-found".
 */
export async function setCatalogProductImage(catalogId: string, id: string, path: string): Promise<SaveOutcome<{ previous: string | null }>> {
  const outcome = await attempt(async () => {
    const [previous] = await withCatalog(catalogId, [
      db.select({ path: products.imagePath }).from(products).where(and(eq(products.id, id), eq(products.catalogId, catalogId))),
      guarded(
        db
          .update(products)
          .set({ imagePath: path, updatedAt: new Date() })
          .where(and(eq(products.id, id), eq(products.catalogId, catalogId)))
          .returning({ id: products.id }),
        "product",
      ),
    ] as const);
    return { status: "saved" as const, previous: previous[0]?.path ?? null };
  });
  return outcome.status === "conflict" ? { status: "not-found" } : outcome;
}
