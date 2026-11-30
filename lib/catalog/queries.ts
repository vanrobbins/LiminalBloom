// What /company/catalog reads (0.7.3 spec §4.2): the company's whole catalog, searched and filtered as /products does,
// with how many stores carry each product. `catalogId` comes from the company guard, never a request. The product
// reads run through withCatalog (row-level security keeps another company's rows out); store_products is out of
// its reach by design, so the carried counts are one separate query as the owner, filtered by the catalog.

import "server-only";

import { and, asc, desc, eq, isNotNull, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, productFootprints, products } from "@/db/schema";
import { withCatalog } from "@/lib/db/with-catalog";
import type { Overrides } from "@/lib/products/footprint";
import {
  SEARCH_LIMIT,
  WORD_SIMILARITY_THRESHOLD,
  categoryColumns,
  definitionConditions,
  imageKeyOf,
  type CategoryRow,
  type ProductDetail,
  type ProductRow,
} from "@/lib/products/queries";
import type { SearchInput, Sort } from "@/lib/products/schemas";
import { effectiveSort, normalizeQuery } from "@/lib/products/search-params";

/** A catalog product with how many of the stores in view carry it. Status is a store's fact, so it has none. */
export type CatalogResult = Omit<ProductRow, "status" | "statusVersion" | "carried" | "imageIsOwn"> & { carriedIn: number };
/** `storeCount`: the stores the counts are out of (the company's, or a regional manager's region). */
export type CatalogPage = { results: CatalogResult[]; total: number; storeCount: number };

const catalogColumns = {
  id: products.id,
  name: products.name,
  styleNumber: products.styleNumber,
  brand: products.brand,
  color: products.color,
  sizeRange: sql<string>`coalesce(${products.sizeRange}, ${productCategories.sizeRange})`,
  sizeIsOwn: sql<boolean>`${products.sizeRange} is not null`,
  swatch: products.swatch,
  texture: products.texture,
  version: products.version,
  categoryId: products.categoryId,
  categoryName: productCategories.name,
  imagePath: products.imagePath,
};

/**
 * How many stores carry each product, and how many stores there are, in one statement. `regionId` narrows both to
 * one region (a regional manager's view). A product nobody carries has no row, so it reads as 0.
 */
export async function carriedCounts(catalogId: string, productIds: readonly string[], regionId: string | null): Promise<{ counts: Map<string, number>; storeCount: number }> {
  const inRegion = (store: string): SQL =>
    regionId === null ? sql`true` : sql`exists (select 1 from store_profiles spr where spr.store_id = ${sql.raw(store)} and spr.region_id = ${regionId})`;
  const ids = productIds.length > 0 ? sql.join(productIds.map((id) => sql`${id}::uuid`), sql`, `) : sql`null::uuid`;
  const result = await db.execute(sql`
    with m as (select count(*)::int as total from store_catalogs sc where sc.catalog_id = ${catalogId}::uuid and ${inRegion("sc.store_id")}),
    n as (
      select sp.product_id, count(*)::int as n from store_products sp
      where sp.catalog_id = ${catalogId}::uuid and sp.product_id in (${ids}) and ${inRegion("sp.store_id")}
      group by sp.product_id)
    select m.total, n.product_id, n.n from m left join n on true`);
  const rows = result.rows as { total: number; product_id: string | null; n: number | null }[];
  const counts = new Map<string, number>();
  for (const row of rows) if (row.product_id) counts.set(row.product_id, row.n ?? 0);
  return { counts, storeCount: rows[0]?.total ?? 0 };
}

async function searchRows(catalogId: string, input: SearchInput, limit: number): Promise<{ rows: Omit<CatalogResult, "carriedIn">[]; total: number }> {
  const q = normalizeQuery(input.q);
  const score = sql`greatest(word_similarity(${q}, ${products.searchText}), word_similarity(${q}, lower(${productCategories.name})))`;
  const first: Record<Sort, SQL[]> = {
    match: [desc(score)],
    name: [],
    updated: [desc(products.updatedAt)],
    added: [desc(products.createdAt)],
  };
  const [, rows] = await withCatalog(catalogId, [
    db.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`),
    db
      .select({ ...catalogColumns, total: sql<number>`(count(*) over ())::int` })
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(and(eq(products.catalogId, catalogId), ...definitionConditions(input)))
      // Ties break on name, then id, so Show more never repeats or skips a card.
      .orderBy(...first[effectiveSort(input)], asc(products.name), asc(products.id))
      .limit(limit)
      .offset(input.offset),
  ] as const);
  return { rows: rows.map(({ total, imagePath, ...row }) => (void total, { ...row, imageKey: imageKeyOf(imagePath) })), total: rows[0]?.total ?? 0 };
}

/** One page of the catalog for the company screen; a regional manager's counts are out of their own region's stores. */
export async function searchCatalog(catalogId: string, input: SearchInput, regionId: string | null, limit = SEARCH_LIMIT): Promise<CatalogPage> {
  const { rows, total } = await searchRows(catalogId, input, limit);
  const { counts, storeCount } = await carriedCounts(catalogId, rows.map((r) => r.id), regionId);
  return { results: rows.map((row) => ({ ...row, carriedIn: counts.get(row.id) ?? 0 })), total, storeCount };
}

/** The ids the filter matches, for a bulk assign: at most `limit`, so the caller can tell "more than the cap" from "exactly the cap". */
export async function searchCatalogIds(catalogId: string, input: SearchInput, limit: number): Promise<string[]> {
  return (await searchRows(catalogId, { ...input, offset: 0 }, limit)).rows.map((r) => r.id);
}

/** The categories (counting every product in each), colors and brands of the whole catalog, for the filters. */
export async function catalogFacets(catalogId: string): Promise<{ categories: CategoryRow[]; colors: string[]; brands: string[] }> {
  const [categories, colors, brands] = await withCatalog(catalogId, [
    db.select(categoryColumns("", true)).from(productCategories).orderBy(asc(sql`lower(${productCategories.name})`)),
    db.selectDistinct({ color: products.color }).from(products).orderBy(asc(products.color)),
    db.selectDistinct({ brand: products.brand }).from(products).where(isNotNull(products.brand)).orderBy(asc(products.brand)),
  ] as const);
  return { categories, colors: colors.map((r) => r.color), brands: brands.flatMap((r) => (r.brand ? [r.brand] : [])) };
}

/** The categories alone, for the forms and the categories screen. */
export async function catalogCategories(catalogId: string): Promise<CategoryRow[]> {
  const [rows] = await withCatalog(catalogId, [
    db.select(categoryColumns("", true)).from(productCategories).orderBy(asc(sql`lower(${productCategories.name})`)),
  ] as const);
  return rows;
}

/**
 * A product and its category for the edit form. The form was made for a store's product, so the store-only fields
 * are fixed here ("in stock", version 0) and the form hides them on the company's screens.
 */
export async function catalogProductDetail(catalogId: string, productId: string): Promise<ProductDetail | null> {
  const [productRows, categoryRows, footprintRows] = await withCatalog(catalogId, [
    db
      .select(catalogColumns)
      .from(products)
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(and(eq(products.id, productId), eq(products.catalogId, catalogId))),
    db
      .select(categoryColumns("", true))
      .from(productCategories)
      .innerJoin(products, eq(products.categoryId, productCategories.id))
      .where(and(eq(products.id, productId), eq(products.catalogId, catalogId))),
    db.select().from(productFootprints).where(eq(productFootprints.productId, productId)),
  ] as const);
  const row = productRows[0];
  const category = categoryRows[0];
  if (!row || !category) return null;
  const overrides: Overrides = {};
  for (const f of footprintRows) overrides[f.presentation] = { columns: f.columns, rows: f.rows };
  const { imagePath, ...rest } = row;
  return { product: { ...rest, status: "in_stock", statusVersion: 0, imageKey: imageKeyOf(imagePath) }, category, overrides, locations: [] };
}

/** The product's image path through the catalog's own row-level security: another company's product finds nothing. */
export async function catalogProductImagePath(catalogId: string, productId: string): Promise<string | null> {
  const [rows] = await withCatalog(catalogId, [db.select({ path: products.imagePath }).from(products).where(eq(products.id, productId))] as const);
  return rows[0]?.path ?? null;
}
