// The styles a product can join and the one it is in (0.7.4 spec §12.3), for the product form's Style picker. Reads as
// the owner, filtered by the catalog the page resolved.

import "server-only";

import { asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { products, productStyles } from "@/db/schema";

import type { SizeRow } from "./colorways";

export type StyleOption = { id: string; name: string; styleNumber: string | null; version: number; colorways: number; categoryId: string | null };

/** Every style of the catalog, A–Z, with its colorway count and the category its colorways share. */
export async function styleOptions(catalogId: string): Promise<StyleOption[]> {
  return db
    .select({
      id: productStyles.id,
      name: productStyles.name,
      styleNumber: productStyles.styleNumber,
      version: productStyles.version,
      colorways: sql<number>`count(${products.id})::int`,
      categoryId: sql<string | null>`(array_agg(${products.categoryId}))[1]`,
    })
    .from(productStyles)
    .leftJoin(products, eq(products.styleId, productStyles.id))
    .where(eq(productStyles.catalogId, catalogId))
    .groupBy(productStyles.id)
    .orderBy(asc(sql`lower(${productStyles.name})`), asc(productStyles.id));
}

/** The style a product is in, if any (null too when the product is not in this catalog). */
export async function styleIdOf(catalogId: string, productId: string): Promise<string | null> {
  const [row] = await db.select({ styleId: products.styleId }).from(products).where(sql`${products.id} = ${productId}::uuid and ${products.catalogId} = ${catalogId}::uuid`);
  return row?.styleId ?? null;
}

/** What the product form's style area reads (components/products/style-section.tsx). `colorways` are the style's dots, this product's included; absent for a style of one. */
export type StyleFormData = {
  options: StyleOption[];
  currentId: string | null;
  colorways?: { id: string; color: string; swatch: string | null; carried?: boolean }[];
  sizes: SizeRow[];
};

export async function styleFormData(
  catalogId: string,
  productId: string | null,
  detail: { sizes?: SizeRow[]; colorways?: { id: string; color: string; swatch: string | null; carried?: boolean }[] },
): Promise<StyleFormData> {
  const [options, currentId] = await Promise.all([styleOptions(catalogId), productId ? styleIdOf(catalogId, productId) : null]);
  const colorways = detail.colorways?.map(({ id, color, swatch, carried }) => ({ id, color, swatch, ...(carried === undefined ? {} : { carried }) }));
  return { options, currentId, sizes: detail.sizes ?? [], ...(colorways ? { colorways } : {}) };
}
