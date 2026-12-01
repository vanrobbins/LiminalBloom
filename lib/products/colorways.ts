// A style's colorways and a colorway's sizes, for the card's dots and the location sheet (0.7.4 spec §12.3).
// One store-scoped batch each. A store sees the colorways it carries; the Whole catalog view sees all of them,
// the uncarried ones flagged `carried: false` (hollow dots). In dot order: colorway_position, then age.

import "server-only";

import { and, asc, inArray, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, productSizes, products, storeProducts, storeSizeStock } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import { locationsFor, type LocationRow } from "./locations";
import { carried, productColumns, toRow } from "./product-columns";
import type { ProductRow } from "./queries";
import { stockFor } from "./stock-columns";

/** quantity: this store's stock of the size, null when no log has set it. */
export type SizeRow = { id: string; label: string; sku: string | null; position: number; quantity?: number | null };
/** Everything a card shows for one colorway, so a dot can switch it in place without a refetch. */
export type ColorwayCard = ProductRow & { locations: LocationRow[]; sizes?: SizeRow[] };

/** The sizes of these colorways, in order; a colorway without sizes has no entry. */
export async function sizesFor(storeId: string, productIds: readonly string[]): Promise<Map<string, SizeRow[]>> {
  const bySize = new Map<string, SizeRow[]>();
  if (productIds.length === 0) return bySize;
  const [rows] = await withStore(storeId, [
    db
      .select({ productId: productSizes.productId, id: productSizes.id, label: productSizes.label, sku: productSizes.sku, position: productSizes.position, quantity: storeSizeStock.quantity })
      .from(productSizes)
      .leftJoin(storeSizeStock, and(eq(storeSizeStock.sizeId, productSizes.id), eq(storeSizeStock.storeId, storeId)))
      .where(inArray(productSizes.productId, [...productIds]))
      .orderBy(asc(productSizes.position), asc(productSizes.createdAt), asc(productSizes.id)),
  ] as const);
  for (const { productId, ...size } of rows) bySize.set(productId, [...(bySize.get(productId) ?? []), size]);
  return bySize;
}

/** Every colorway of these styles the store carries (all of them with `wholeCatalog`), keyed by style id. */
export async function colorwaysFor(storeId: string, styleIds: readonly string[], wholeCatalog: boolean): Promise<Map<string, ColorwayCard[]>> {
  const byStyle = new Map<string, ColorwayCard[]>();
  if (styleIds.length === 0) return byStyle;
  const [rows] = await withStore(storeId, [
    db
      .select({
        ...productColumns,
        status: sql<ProductRow["status"]>`coalesce(${storeProducts.status}, 'in_stock')`,
        statusVersion: sql<number>`coalesce(${storeProducts.version}, 0)`,
        carried: sql<boolean>`${storeProducts.productId} is not null`,
        styleId: products.styleId,
      })
      .from(products)
      .leftJoin(storeProducts, carried(storeId))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(and(inArray(products.styleId, [...styleIds]), wholeCatalog ? undefined : sql`${storeProducts.productId} is not null`))
      .orderBy(sql`${products.colorwayPosition} asc nulls last`, asc(products.createdAt), asc(products.id)),
  ] as const);
  const ids = rows.map((r) => r.id);
  const [locations, sizes, stock] = await Promise.all([locationsFor(storeId, ids), sizesFor(storeId, ids), stockFor(storeId, ids)]);
  for (const { styleId, ...rest } of rows) {
    if (!styleId) continue;
    const row = toRow(rest);
    const own = sizes.get(row.id);
    const info = stock.get(row.id);
    const card: ColorwayCard = { ...row, ...(info ? { stock: info } : {}), locations: locations.filter((l) => l.productId === row.id), ...(own ? { sizes: own } : {}) };
    byStyle.set(styleId, [...(byStyle.get(styleId) ?? []), card]);
  }
  return byStyle;
}
