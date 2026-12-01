// Two statements the style rules need inside other writes (0.7.4 spec §12.1, §12.2). They live apart from
// write.ts so styles.ts and the product writes can both use them without importing each other.

import { sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";

/** The label `layout_assert` raises when a colorway would sit in a style with another category. */
export const STYLE_CATEGORY_LABEL = "style-category";

/**
 * Run after the write that sets a product's style or category, in the same batch: every colorway of the
 * product's style must share its category, or the batch rolls back with the "style-category" label. A product
 * with no style passes.
 */
export const styleCategoryAssert = (productId: string): BatchItem<"pg"> =>
  db.execute(sql`
    select layout_assert(not exists (
      select 1 from products me join products other on other.style_id = me.style_id and other.id <> me.id
      where me.id = ${productId}::uuid and other.category_id <> me.category_id
    ), ${STYLE_CATEGORY_LABEL})`);

/** Run after any write that deletes products: a style left with no colorway goes too (spec §12.3). */
export const dropEmptyStyles = (catalogId: string): BatchItem<"pg"> =>
  db.execute(sql`
    delete from product_styles s where s.catalog_id = ${catalogId}::uuid
      and not exists (select 1 from products p where p.style_id = s.id)`);
