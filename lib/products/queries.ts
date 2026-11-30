// The product library's reads (spec §7), each in one store-scoped batch. Products
// are read through store_products (the ones this store carries, with its own status);
// the explicit store filters keep the queries right on their own, and row-level
// security hides other stores and other catalogs even if one were missing.

import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, productFootprints, productLocations, products, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { adjustedOffFor, type AdjustedOff } from "@/lib/planograms/adjust-queries";
import type { ProductStatus } from "@/lib/product-status";

import type { CategoryDefaults, Overrides } from "./footprint";
import { locationsFor, type LocationRow } from "./locations";
import type { Place, SearchInput, Sort, Texture } from "./schemas";
import { effectiveSort, isTextQuery, normalizeQuery } from "./search-params";

export const SEARCH_LIMIT = 30;
// pg_trgm's default (0.6) misses "hi rise pnt", which scores 0.533 against "high-rise pant ...". At 0.3
// looser matches come through too ("high rise pant" scores 0.333 against "Rise Tee"), ranked below the
// closer ones.
export const WORD_SIMILARITY_THRESHOLD = "0.3";

// Pure, so the screen can use them too; re-exported for the callers here.
export { isTextQuery, normalizeQuery };

/** The file name only: it changes whenever the image does, so it busts the browser cache. */
export function imageKeyOf(path: string | null): string | null {
  return path ? path.slice(path.lastIndexOf("/") + 1) : null;
}

export type ProductRow = {
  id: string;
  name: string;
  styleNumber: string | null;
  brand: string | null;
  color: string;
  /** The product's own size range, else its category's (Week 6.5 spec §3.4); "" means none. */
  sizeRange: string;
  /** Whether `sizeRange` is the product's own rather than inherited. */
  sizeIsOwn: boolean;
  /** The drawing's own colour, or null to match the colour word. */
  swatch: string | null;
  texture: Texture;
  status: ProductStatus;
  /** The version of this store's carried row (store_products); status writes check it, `version` is the product's own. */
  statusVersion: number;
  version: number;
  categoryId: string;
  categoryName: string;
  imageKey: string | null;
  /** This store set its own image for the product (store_products.image_override); absent reads as no. */
  imageIsOwn?: boolean;
  /** False for a catalog product this store does not carry (the Whole catalog view); absent reads as carried. */
  carried?: boolean;
};

/** `adjustedOff`: fixtures a published Quick Adjust took this product off (0.7.0.9); absent reads as none. */
export type SearchResult = ProductRow & { locations: LocationRow[]; adjustedOff?: AdjustedOff[] };
export type SearchPage = { results: SearchResult[]; total: number };

export type CategoryRow = CategoryDefaults & { id: string; name: string; sizeRange: string; version: number; productCount: number };

export type ProductDetail = { product: ProductRow; category: CategoryRow; overrides: Overrides; locations: LocationRow[] };

const productColumns = {
  id: products.id,
  name: products.name,
  styleNumber: products.styleNumber,
  brand: products.brand,
  color: products.color,
  sizeRange: sql<string>`coalesce(${products.sizeRange}, ${productCategories.sizeRange})`,
  sizeIsOwn: sql<boolean>`${products.sizeRange} is not null`,
  swatch: products.swatch,
  texture: products.texture,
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
const carried = (storeId: string) => and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId));

function toRow<T extends { imagePath: string | null }>({ imagePath, ...rest }: T): Omit<T, "imagePath"> & { imageKey: string | null } {
  return { ...rest, imageKey: imageKeyOf(imagePath) };
}

const located = (where: SQL) => sql`exists (select 1 from ${productLocations} where ${productLocations.productId} = ${products.id} and ${where})`;

export function placeCondition(place: Place): SQL {
  if (place === "floor") return located(sql`${productLocations.faceId} is not null`);
  if (place === "stockroom") return located(sql`${productLocations.binId} is not null`);
  return sql`not ${located(sql`true`)}`;
}

/**
 * The conditions on a product's own definition: text, category, color and brand. Parameters, never string-built:
 * quotes, % and _ are just characters here. Shared with the company catalog's search (lib/catalog/queries.ts).
 */
export function definitionConditions(input: SearchInput): SQL[] {
  const q = normalizeQuery(input.q);
  const conditions: SQL[] = [];
  if (isTextQuery(q)) conditions.push(sql`(${q} <% ${products.searchText} or ${q} <% lower(${productCategories.name}))`);
  if (input.categoryIds.length > 0) conditions.push(inArray(products.categoryId, input.categoryIds));
  if (input.colors.length > 0) {
    conditions.push(inArray(sql`lower(${products.color})`, input.colors.map((c) => c.toLowerCase())));
  }
  if (input.brands.length > 0) conditions.push(inArray(sql`lower(${products.brand})`, input.brands.map((b) => b.toLowerCase())));
  return conditions;
}

// The total is a window count taken before the limit, so one query answers both.
async function searchRows(storeId: string, input: SearchInput, limit: number): Promise<{ rows: ProductRow[]; total: number }> {
  const q = normalizeQuery(input.q);
  const categoryName = sql`lower(${productCategories.name})`;

  const conditions: SQL[] = definitionConditions(input);
  if (input.statuses.length > 0) conditions.push(inArray(storeProducts.status, input.statuses));
  // The carried-only list is the inner join; Whole catalog keeps the products this store does not carry (status then reads as in stock, `carried` false).
  if (!input.wholeCatalog) conditions.push(sql`${storeProducts.productId} is not null`);
  if (input.places.length > 0) conditions.push(or(...input.places.map(placeCondition)) as SQL);

  const score = sql`greatest(word_similarity(${q}, ${products.searchText}), word_similarity(${q}, ${categoryName}))`;
  // Ties break on name, then id, so Show more never repeats or skips a card.
  const first: Record<Sort, SQL[]> = {
    match: [desc(score)],
    name: [],
    // A status change is an update too (it moves the carried row, not the product).
    updated: [desc(sql`greatest(${products.updatedAt}, ${storeProducts.updatedAt})`)],
    added: [desc(products.createdAt)],
  };
  const [, rows] = await withStore(storeId, [
    db.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`),
    db
      .select({
        ...productColumns,
        status: sql<ProductStatus>`coalesce(${storeProducts.status}, 'in_stock')`,
        statusVersion: sql<number>`coalesce(${storeProducts.version}, 0)`,
        carried: sql<boolean>`${storeProducts.productId} is not null`,
        total: sql<number>`(count(*) over ())::int`,
      })
      .from(products)
      .leftJoin(storeProducts, carried(storeId))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(and(...conditions))
      .orderBy(...first[effectiveSort(input)], asc(products.name), asc(products.id))
      .limit(limit)
      .offset(input.offset),
  ] as const);
  return { rows: rows.map(({ total, ...row }) => (void total, toRow(row))), total: rows[0]?.total ?? 0 };
}

export async function searchProducts(storeId: string, input: SearchInput, limit = SEARCH_LIMIT): Promise<ProductRow[]> {
  return (await searchRows(storeId, input, limit)).rows;
}

export async function search(storeId: string, input: SearchInput, limit = SEARCH_LIMIT): Promise<SearchPage> {
  const { rows, total } = await searchRows(storeId, input, limit);
  const ids = rows.map((r) => r.id);
  const [locations, off] = await Promise.all([locationsFor(storeId, ids), adjustedOffFor(storeId, ids)]);
  return { results: rows.map((row) => ({ ...row, locations: locations.filter((l) => l.productId === row.id), adjustedOff: off.get(row.id) ?? [] })), total };
}

// Counts the products this store carries in the category (its confirm text names them).
export const categoryColumns = (storeId: string, wholeCatalog = false) => ({
  id: productCategories.id,
  name: productCategories.name,
  ...{ sideHungColumns: productCategories.sideHungColumns, sideHungRows: productCategories.sideHungRows },
  ...{ faceOutColumns: productCategories.faceOutColumns, faceOutRows: productCategories.faceOutRows },
  foldedColumns: productCategories.foldedColumns,
  foldedRows: productCategories.foldedRows,
  sizeRange: productCategories.sizeRange,
  version: productCategories.version,
  productCount: wholeCatalog
    ? sql<number>`(select count(*)::int from ${products} p2 where p2.category_id = product_categories.id)`
    : sql<number>`(select count(*)::int from ${products} p2 join ${storeProducts} sp on sp.product_id = p2.id and sp.store_id = ${storeId} where p2.category_id = product_categories.id)`,
});

/** `wholeCatalog`: count every product of the category's catalog, as a company category delete takes them all. */
export async function listCategories(storeId: string, wholeCatalog = false): Promise<CategoryRow[]> {
  const [rows] = await withStore(storeId, [
    db
      .select(categoryColumns(storeId, wholeCatalog))
      .from(productCategories)
      .orderBy(asc(sql`lower(${productCategories.name})`)),
  ] as const);
  return rows;
}

/** `wholeCatalog`: the company store's whole catalog, not only what it carries. */
export async function listColors(storeId: string, wholeCatalog = false): Promise<string[]> {
  const [rows] = await withStore(storeId, [
    (wholeCatalog
      ? db.selectDistinct({ color: products.color }).from(products)
      : db.selectDistinct({ color: products.color }).from(products).innerJoin(storeProducts, carried(storeId))
    ).orderBy(asc(products.color)),
  ] as const);
  return rows.map((r) => r.color);
}

/** The distinct brands of the products listed (carried, or the whole catalog), for the brand filter; products with no brand add none. */
export async function listBrands(storeId: string, wholeCatalog = false): Promise<string[]> {
  const [rows] = await withStore(storeId, [
    (wholeCatalog
      ? db.selectDistinct({ brand: products.brand }).from(products).where(isNotNull(products.brand))
      : db.selectDistinct({ brand: products.brand }).from(products).innerJoin(storeProducts, carried(storeId)).where(isNotNull(products.brand))
    ).orderBy(asc(products.brand)),
  ] as const);
  return rows.flatMap((r) => (r.brand ? [r.brand] : []));
}

export async function productDetail(storeId: string, productId: string): Promise<ProductDetail | null> {
  const [productRows, categoryRows, footprintRows] = await withStore(storeId, [
    db
      .select(productColumns)
      .from(products)
      .innerJoin(storeProducts, carried(storeId))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(eq(products.id, productId)),
    db
      .select(categoryColumns(storeId))
      .from(productCategories)
      .innerJoin(products, eq(products.categoryId, productCategories.id))
      .innerJoin(storeProducts, carried(storeId))
      .where(eq(products.id, productId)),
    db.select().from(productFootprints).where(eq(productFootprints.productId, productId)),
  ] as const);
  const product = productRows[0];
  const category = categoryRows[0];
  if (!product || !category) return null;
  const overrides: Overrides = {};
  for (const f of footprintRows) overrides[f.presentation] = { columns: f.columns, rows: f.rows };
  return { product: toRow(product), category, overrides, locations: await locationsFor(storeId, [productId]) };
}

export async function productImagePath(storeId: string, productId: string): Promise<string | null> {
  const [rows] = await withStore(storeId, [
    db
      .select({ path: sql<string | null>`coalesce(${storeProducts.imageOverride}, ${products.imagePath})` })
      .from(products)
      // A left join: the Whole catalog view shows products this store does not carry, which have no override.
      .leftJoin(storeProducts, carried(storeId))
      .where(eq(products.id, productId)),
  ] as const);
  return rows[0]?.path ?? null;
}

/** A product of the store's catalog, carried or not (the company catalog view, 0.7.3 spec §4.1). */
export type CatalogProductRow = Omit<ProductRow, "status" | "statusVersion"> & { status: ProductStatus | null; statusVersion: number | null; carried: boolean };

/** Every product of the store's catalog: a left join to this store's carried rows, so `status` is null when not carried. */
export async function listCatalogProducts(storeId: string): Promise<CatalogProductRow[]> {
  const [rows] = await withStore(storeId, [
    db
      .select({ ...productColumns, status: storeProducts.status, carried: sql<boolean>`${storeProducts.productId} is not null` })
      .from(products)
      .leftJoin(storeProducts, carried(storeId))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .orderBy(asc(products.name), asc(products.id)),
  ] as const);
  return rows.map(toRow);
}
