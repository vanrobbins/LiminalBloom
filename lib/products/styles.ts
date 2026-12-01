// Styles: groups of colorways (0.7.4 spec §12). Every write is the catalog owner's, so each takes the
// `catalogId` the action resolved (a standalone store's own, or the company's for a `company.catalog`
// holder) and runs through withCatalog; a store's carried rows are out of reach. Colorways stay separate
// products. All colorways of a style share a category, checked in the same batch as the write
// (style-guards.ts). A style left with no colorway is deleted with it (spec §12.3).

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import { products, productStyles } from "@/db/schema";
import { withCatalog } from "@/lib/db/with-catalog";

import type { ProductInput } from "./schemas";
import { dropEmptyStyles, styleCategoryAssert } from "./style-guards";
import { attempt, guarded, overrideInserts, productRow, type SaveOutcome } from "./write";

type Statements = [BatchItem<"pg">, ...BatchItem<"pg">[]];

/** The statements that make a style from an ungrouped product (named after it) and put the product first in it. */
const styleFrom = (catalogId: string, productId: string, styleId: string): [BatchItem<"pg">, BatchItem<"pg">] => [
  db.execute(sql`
    insert into product_styles (id, catalog_id, name)
    select ${styleId}::uuid, p.catalog_id, left(p.name, 80) from products p
    where p.id = ${productId}::uuid and p.catalog_id = ${catalogId}::uuid and p.style_id is null`),
  // No row (not in this catalog, or already in a style) fails the guard and rolls the style back.
  guarded(
    db
      .update(products)
      .set({ styleId, colorwayPosition: 0, updatedAt: new Date() })
      .where(and(eq(products.id, productId), eq(products.catalogId, catalogId), isNull(products.styleId)))
      .returning({ id: products.id }),
    "product",
  ),
];

/** Makes a style from an ungrouped product. */
export function createStyle(catalogId: string, productId: string): Promise<SaveOutcome<{ styleId: string }>> {
  return attempt(async () => {
    const styleId = randomUUID();
    await withCatalog(catalogId, styleFrom(catalogId, productId, styleId));
    return { status: "saved" as const, styleId };
  });
}

/** Puts an ungrouped product last in an existing style; refused when its category differs from the style's. */
export function addToStyle(catalogId: string, productId: string, styleId: string): Promise<SaveOutcome> {
  return attempt(async () => {
    await withCatalog(catalogId, [
      guarded(
        db
          .update(products)
          .set({
            styleId,
            colorwayPosition: sql`(select coalesce(max(o.colorway_position), -1) + 1 from products o where o.style_id = ${styleId}::uuid)`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(products.id, productId),
              eq(products.catalogId, catalogId),
              isNull(products.styleId),
              sql`exists (select 1 from product_styles s where s.id = ${styleId}::uuid and s.catalog_id = ${catalogId}::uuid)`,
            ),
          )
          .returning({ id: products.id }),
        "product",
      ),
      styleCategoryAssert(productId),
    ]);
    return { status: "saved" as const };
  });
}

/** "Remove from style": ungroups the colorway; a style left empty is deleted. */
export function removeFromStyle(catalogId: string, productId: string): Promise<SaveOutcome> {
  return attempt(async () => {
    await withCatalog(catalogId, [
      guarded(
        db
          .update(products)
          .set({ styleId: null, colorwayPosition: null, updatedAt: new Date() })
          .where(and(eq(products.id, productId), eq(products.catalogId, catalogId), isNotNull(products.styleId)))
          .returning({ id: products.id }),
        "product",
      ),
      dropEmptyStyles(catalogId),
    ]);
    return { status: "saved" as const };
  });
}

const editStyle = (catalogId: string, id: string, version: number, set: { name: string } | { styleNumber: string | null }): Promise<SaveOutcome> =>
  attempt(async () => {
    await withCatalog(catalogId, [
      guarded(
        db
          .update(productStyles)
          .set({ ...set, version: sql`${productStyles.version} + 1`, updatedAt: new Date() })
          .where(and(eq(productStyles.id, id), eq(productStyles.catalogId, catalogId), eq(productStyles.version, version)))
          .returning({ id: productStyles.id }),
        "style",
      ),
    ]);
    return { status: "saved" as const };
  });

export const renameStyle = (catalogId: string, id: string, version: number, name: string) => editStyle(catalogId, id, version, { name });

/** The style's shared number ("4471"); unique per catalog, any case. Null clears it. */
export const setStyleNumber = (catalogId: string, id: string, version: number, styleNumber: string | null) =>
  editStyle(catalogId, id, version, { styleNumber });

/** Sets the colour dots' order: `productIds` must be exactly the style's colorways, first to last. */
export function reorderColorways(catalogId: string, styleId: string, productIds: readonly string[]): Promise<SaveOutcome> {
  return attempt(async () => {
    const list = sql.join(productIds.map((id) => sql`${id}::uuid`), sql`, `);
    await withCatalog(catalogId, [
      db.execute(sql`
        with changed as (
          update products p set colorway_position = v.pos - 1
          from unnest(array[${list}]) with ordinality as v(id, pos)
          where p.id = v.id and p.style_id = ${styleId}::uuid and p.catalog_id = ${catalogId}::uuid
          returning p.id)
        select layout_assert((select count(*) from changed) = ${productIds.length}
          and (select count(*) from products where style_id = ${styleId}::uuid) = ${productIds.length}, 'style')`),
    ]);
    return { status: "saved" as const };
  });
}

/**
 * A new colorway for the source's style, saved from the form the person filled in (colour, swatch, image).
 * An ungrouped source gets a style made from it first, in the same batch. `input.categoryId` must be the
 * style's category: a different one is refused ("style-category").
 */
export async function addColorway(catalogId: string, sourceId: string, input: ProductInput): Promise<SaveOutcome<{ id: string; styleId: string }>> {
  const [source] = await db
    .select({ styleId: products.styleId })
    .from(products)
    .where(and(eq(products.id, sourceId), eq(products.catalogId, catalogId)));
  if (!source) return { status: "not-found" };
  return attempt(async () => {
    const id = randomUUID();
    const styleId = source.styleId ?? randomUUID();
    const statements = [
      ...(source.styleId ? [] : styleFrom(catalogId, sourceId, styleId)),
      db.insert(products).values({
        id,
        catalogId,
        ...productRow(input),
        styleId,
        colorwayPosition: sql`(select coalesce(max(o.colorway_position), -1) + 1 from products o where o.style_id = ${styleId}::uuid)`,
      }),
      styleCategoryAssert(id),
      ...overrideInserts(catalogId, id, input.categoryId, input.overrides),
    ] as Statements;
    await withCatalog(catalogId, statements);
    return { status: "saved" as const, id, styleId };
  });
}
