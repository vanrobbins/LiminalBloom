// What the style writes' forms and bulk actions read (0.7.4 spec §12.3). Reads as the owner, filtered by the
// catalog the action resolved, so another catalog's id is simply a miss.

import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { productFootprints, products } from "@/db/schema";

import { PRESENTATIONS } from "./footprint";
import type { ProductInput } from "./schemas";

export type ColorwayPrefill = Pick<ProductInput, "name" | "brand" | "categoryId" | "overrides"> & { styleId: string | null; priceCents: number | null };

/** What the Add colorway form starts from: the source's name, brand, category, footprint and style (colour, swatch and image stay empty); null when it is not in this catalog. */
export async function colorwayPrefill(catalogId: string, sourceId: string): Promise<ColorwayPrefill | null> {
  const [[source], footprints] = await Promise.all([
    db
      .select({ name: products.name, brand: products.brand, categoryId: products.categoryId, styleId: products.styleId, priceCents: products.priceCents })
      .from(products)
      .where(and(eq(products.id, sourceId), eq(products.catalogId, catalogId))),
    db.select().from(productFootprints).where(and(eq(productFootprints.productId, sourceId), eq(productFootprints.catalogId, catalogId))),
  ]);
  if (!source) return null;
  const overrides = Object.fromEntries(
    PRESENTATIONS.map((p) => {
      const row = footprints.find((f) => f.presentation === p);
      return [p, row ? { columns: row.columns, rows: row.rows } : null];
    }),
  ) as ColorwayPrefill["overrides"];
  return { ...source, overrides };
}

/** The colorways of a style in dot order, for Assign all; empty when the style is not in this catalog. */
export async function styleProductIds(catalogId: string, styleId: string): Promise<string[]> {
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.catalogId, catalogId), eq(products.styleId, styleId)))
    .orderBy(asc(products.colorwayPosition), asc(products.createdAt));
  return rows.map((r) => r.id);
}
