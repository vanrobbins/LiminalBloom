// What a style adds to text search (0.7.4 spec §12.3): a colorway also matches on its sizes' labels and SKUs and
// on its style's name and number, and a style collapses to one row, the colorway the shopper should see first.
// Shared by /products and the company catalog.

import { sql, type SQL } from "drizzle-orm";

import { productCategories, productSizes, productStyles, products } from "@/db/schema";

const styleText = sql`lower(${productStyles.name} || ' ' || coalesce(${productStyles.styleNumber}, ''))`;

/** A size of this colorway whose label is the query or whose SKU starts with it (trigrams would match "30" to "32"). */
const sizeHit = (q: string): SQL =>
  sql`exists (select 1 from ${productSizes} where ${productSizes.productId} = ${products.id} and (lower(${productSizes.label}) = ${q} or starts_with(lower(coalesce(${productSizes.sku}, '')), ${q})))`;

const styleHit = (q: string): SQL =>
  sql`exists (select 1 from ${productStyles} where ${productStyles.id} = ${products.styleId} and ${q} <% ${styleText})`;

/** The colorway's own text, its category, its sizes, or its style. */
export function textCondition(q: string): SQL {
  return sql`(${q} <% ${products.searchText} or ${q} <% lower(${productCategories.name}) or ${sizeHit(q)} or ${styleHit(q)})`;
}

/** Best match: the colorway's text, category or style; a size hit counts as a full match. */
export function matchScore(q: string): SQL {
  return sql`greatest(word_similarity(${q}, ${products.searchText}), word_similarity(${q}, lower(${productCategories.name})), coalesce((select word_similarity(${q}, ${styleText}) from ${productStyles} where ${productStyles.id} = ${products.styleId}), 0), case when ${sizeHit(q)} then 1 else 0 end)`;
}

/** One group per style; a product with no style is a group of one. */
export const styleKey = sql`coalesce(${products.styleId}, ${products.id})`;
