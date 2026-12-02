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
import { colorwaysFor, sizesFor, type ColorwayCard, type SizeRow } from "./colorways";
import { imageKeyOf } from "./image-key";
import { locationsFor, type LocationRow } from "./locations";
import { carried, productColumns, toRow } from "./product-columns";
import type { Place, SearchInput, Sort, Texture } from "./schemas";
import { effectiveSort, isTextQuery, normalizeQuery } from "./search-params";
import { stockFor } from "./stock-columns";
import type { StockInfo } from "./stock-text";
import { matchScore, styleKey, textCondition } from "./style-search";

export const SEARCH_LIMIT = 30;
// pg_trgm's default (0.6) misses "hi rise pnt", which scores 0.533 against "high-rise pant ...". At 0.3
// looser matches come through too ("high rise pant" scores 0.333 against "Rise Tee"), ranked below the
// closer ones.
export const WORD_SIMILARITY_THRESHOLD = "0.3";

// Pure, so the screen can use them too; re-exported for the callers here.
export { isTextQuery, normalizeQuery };

export { imageKeyOf };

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
  /** Retail price in whole cents; null or absent when unpriced (0.7.7). */
  priceCents?: number | null;
  /** This store set its own image for the product (store_products.image_override); absent reads as no. */
  imageIsOwn?: boolean;
  /** False for a catalog product this store does not carry (the Whole catalog view); absent reads as carried. */
  carried?: boolean;
  /** This store's stock of the product (0.7.4): the number on hand and what the newest log sold; absent when not carried or not read. */
  stock?: StockInfo;
};

/**
 * `adjustedOff`: fixtures a published Quick Adjust took this product off (0.7.0.9); absent reads as none.
 * One result per style (0.7.4): the row is the colorway the card opens on (the one the search matched, else the first
 * the store carries by colorway_position). `colorways` lists every colorway the card can switch to, this one included,
 * in dot order (the uncarried ones too, `carried: false`, in the Whole catalog view); absent for a style of one or a
 * product with no style, which read exactly as before. `matchedProductId` is the colorway a text search opened on
 * (= `id`), present only with `colorways`. `sizes` is this colorway's sizes, absent when it has none.
 */
export type SearchResult = ProductRow & {
  locations: LocationRow[];
  adjustedOff?: AdjustedOff[];
  sizes?: SizeRow[];
  colorways?: ColorwayCard[];
  /** The style the colorways belong to; present with `colorways` ("Carry all N colorways"). */
  styleId?: string;
  matchedProductId?: string;
};
export type SearchPage = { results: SearchResult[]; total: number };

export type CategoryRow = CategoryDefaults & { id: string; name: string; sizeRange: string; version: number; productCount: number };

/** `sizes` and `colorways` (the dots, siblings the store carries) as on SearchResult: absent when there are none. */
export type ProductDetail = { product: ProductRow; category: CategoryRow; overrides: Overrides; locations: LocationRow[]; sizes?: SizeRow[]; colorways?: ColorwayCard[] };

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
  if (isTextQuery(q)) conditions.push(textCondition(q));
  if (input.categoryIds.length > 0) conditions.push(inArray(products.categoryId, input.categoryIds));
  if (input.colors.length > 0) {
    conditions.push(inArray(sql`lower(${products.color})`, input.colors.map((c) => c.toLowerCase())));
  }
  if (input.brands.length > 0) conditions.push(inArray(sql`lower(${products.brand})`, input.brands.map((b) => b.toLowerCase())));
  return conditions;
}

// The total is a window count taken before the limit, so one query answers both.
// `byStyle`: one row per style (the colorway the card opens on); false lists every colorway, as the palette and the planogram picker need.
async function searchRows(storeId: string, input: SearchInput, limit: number, byStyle: boolean): Promise<{ rows: (ProductRow & { styleId: string | null })[]; total: number }> {
  const q = normalizeQuery(input.q);

  const conditions: SQL[] = definitionConditions(input);
  if (input.statuses.length > 0) conditions.push(inArray(storeProducts.status, input.statuses));
  // The carried-only list is the inner join; Whole catalog keeps the products this store does not carry (status then reads as in stock, `carried` false).
  if (!input.wholeCatalog) conditions.push(sql`${storeProducts.productId} is not null`);
  if (input.places.length > 0) conditions.push(or(...input.places.map(placeCondition)) as SQL);

  const score = matchScore(q);
  // Ties break on name, then id, so Show more never repeats or skips a card.
  const first: Record<Sort, SQL[]> = {
    match: [desc(score)],
    name: [],
    // A status change is an update too (it moves the carried row, not the product).
    updated: [desc(sql`greatest(${products.updatedAt}, ${storeProducts.updatedAt})`)],
    added: [desc(products.createdAt)],
  };
  // Of the colorways that pass every filter, the best text match (when searching), then a carried one, then the first by position stands for its style.
  const text = isTextQuery(q);
  const ranked = db
    .select({
      id: products.id,
      rn: sql<number>`row_number() over (partition by ${styleKey} order by ${text ? score : sql`0`} desc, (${storeProducts.productId} is null), ${products.colorwayPosition} nulls last, ${products.createdAt}, ${products.id})`.as("rn"),
    })
    .from(products)
    .leftJoin(storeProducts, carried(storeId))
    .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
    .where(and(...conditions))
    .as("ranked");
  const [, rows] = await withStore(storeId, [
    db.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`),
    db
      .select({
        ...productColumns,
        status: sql<ProductStatus>`coalesce(${storeProducts.status}, 'in_stock')`,
        statusVersion: sql<number>`coalesce(${storeProducts.version}, 0)`,
        carried: sql<boolean>`${storeProducts.productId} is not null`,
        styleId: products.styleId,
        total: sql<number>`(count(*) over ())::int`,
      })
      .from(products)
      .leftJoin(storeProducts, carried(storeId))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .innerJoin(ranked, byStyle ? and(eq(ranked.id, products.id), eq(ranked.rn, 1)) : eq(ranked.id, products.id))
      .orderBy(...first[effectiveSort(input)], asc(products.name), asc(products.id))
      .limit(limit)
      .offset(input.offset),
  ] as const);
  return { rows: rows.map(({ total, ...row }) => (void total, toRow(row))), total: rows[0]?.total ?? 0 };
}

/** Every colorway as its own row (the planogram picker). */
export async function searchProducts(storeId: string, input: SearchInput, limit = SEARCH_LIMIT): Promise<ProductRow[]> {
  return (await searchRows(storeId, input, limit, false)).rows.map(({ styleId, ...row }) => (void styleId, row));
}

/** `byStyle: false` lists every colorway as its own row, as the palette does ("Linen pant · Navy"). */
export async function search(storeId: string, input: SearchInput, limit = SEARCH_LIMIT, byStyle = true): Promise<SearchPage> {
  const { rows, total } = await searchRows(storeId, input, limit, byStyle);
  const ids = rows.map((r) => r.id);
  const styleIds = [...new Set(rows.flatMap((r) => (byStyle && r.styleId ? [r.styleId] : [])))];
  const [locations, off, sizes, dots, stock] = await Promise.all([
    locationsFor(storeId, ids),
    adjustedOffFor(storeId, ids),
    sizesFor(storeId, ids),
    colorwaysFor(storeId, styleIds, input.wholeCatalog),
    stockFor(storeId, ids),
  ]);
  const text = isTextQuery(normalizeQuery(input.q));
  const results = rows.map(({ styleId, ...row }): SearchResult => {
    const colorways = styleId && byStyle ? dots.get(styleId) : undefined;
    const own = sizes.get(row.id);
    const info = stock.get(row.id);
    return {
      ...row,
      ...(info ? { stock: info } : {}),
      locations: locations.filter((l) => l.productId === row.id),
      adjustedOff: off.get(row.id) ?? [],
      ...(own ? { sizes: own } : {}),
      ...(colorways && colorways.length > 1 ? { colorways, ...(styleId ? { styleId } : {}), ...(text ? { matchedProductId: row.id } : {}) } : {}),
    };
  });
  return { results, total };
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
      .select({ ...productColumns, styleId: products.styleId })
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
  const dots = product.styleId ? (await colorwaysFor(storeId, [product.styleId], false)).get(product.styleId) : undefined;
  const [locations, sizes, stock] = await Promise.all([locationsFor(storeId, [productId]), sizesFor(storeId, [productId]), stockFor(storeId, [productId])]);
  const own = sizes.get(productId);
  const info = stock.get(productId);
  const { styleId, ...row } = product;
  void styleId;
  return {
    product: { ...toRow(row), ...(info ? { stock: info } : {}) },
    category,
    overrides,
    locations,
    ...(own ? { sizes: own } : {}),
    ...(dots && dots.length > 1 ? { colorways: dots } : {}),
  };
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

