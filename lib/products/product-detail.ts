// The product library's reads (spec §7), each in one store-scoped batch. Products
// are read through store_products (the ones this store carries, with its own status);
// the explicit store filters keep the queries right on their own, and row-level
// security hides other stores and other catalogs even if one were missing.

import "server-only";

import { asc, eq, isNotNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, productFootprints, products, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import { colorwaysFor, sizesFor, type ColorwayCard, type SizeRow } from "./colorways";
import type { CategoryDefaults, Overrides } from "./footprint";
import { locationsFor, type LocationRow } from "./locations";
import { carried, productColumns, toRow } from "./product-columns";
import type { ProductRow } from "./search-rows";
import { stockFor } from "./stock-columns";

export type CategoryRow = CategoryDefaults & { id: string; name: string; sizeRange: string; version: number; productCount: number };

/** `sizes` and `colorways` (the dots, siblings the store carries) as on SearchResult: absent when there are none. */
export type ProductDetail = { product: ProductRow; category: CategoryRow; overrides: Overrides; locations: LocationRow[]; sizes?: SizeRow[]; colorways?: ColorwayCard[] };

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


