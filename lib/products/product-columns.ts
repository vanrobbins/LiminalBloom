// The columns every store-scoped product read selects, and the join that keeps them to this store's carried
// products (split from queries.ts so colorways.ts can share them).

import { and, eq, sql } from "drizzle-orm";

import { productCategories, products, storeProducts } from "@/db/schema";

import { imageKeyOf } from "./image-key";

export const productColumns = {
  id: products.id,
  name: products.name,
  styleNumber: products.styleNumber,
  brand: products.brand,
  color: products.color,
  sizeRange: sql<string>`coalesce(${products.sizeRange}, ${productCategories.sizeRange})`,
  sizeIsOwn: sql<boolean>`${products.sizeRange} is not null`,
  swatch: products.swatch,
  texture: products.texture,
  priceCents: products.priceCents,
  status: storeProducts.status,
  statusVersion: storeProducts.version,
  version: products.version,
  categoryId: products.categoryId,
  categoryName: productCategories.name,
  // This store's own image wins when it has one (0.7.3 spec §4.3).
  imagePath: sql<string | null>`coalesce(${storeProducts.imageOverride}, ${products.imagePath})`,
  imageIsOwn: sql<boolean>`${storeProducts.imageOverride} is not null`,
};

/** The join every product read goes through: only products this store carries, with its status. */
export const carried = (storeId: string) => and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId));

export function toRow<T extends { imagePath: string | null }>({ imagePath, ...rest }: T): Omit<T, "imagePath"> & { imageKey: string | null } {
  return { ...rest, imageKey: imageKeyOf(imagePath) };
}
