// Migration 0006 against the real dev database: store isolation through RLS,
// store-scoped keys, the location shape, and the generated search text.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  productCategories,
  productFootprints,
  productLocations,
  products,
  stockroomBins,
  storeProducts,
} from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";

import { catalogOf, dropStores, makeStore, seedStoreFixtures } from "./test-stores";

afterAll(dropStores);

describe("row-level security on the product library", () => {
  it("shows a store only its own rows in all six tables", async () => {
    const a = await makeStore("rls-a");
    const b = await makeStore("rls-b");
    const fa = await seedStoreFixtures(a);
    const fb = await seedStoreFixtures(b);
    await db.insert(productFootprints).values([
      { catalogId: await catalogOf(a), productId: fa.productId, presentation: "side_hung", columns: 1, rows: 3 },
      { catalogId: await catalogOf(b), productId: fb.productId, presentation: "side_hung", columns: 1, rows: 3 },
    ]);
    // No store filter on purpose: only the policies narrow these (by catalog for the catalog tables, by store for the rest).
    const [p, c, f, s, l, sp] = await withStore(a, [
      db.select({ owner: products.catalogId }).from(products),
      db.select({ owner: productCategories.catalogId }).from(productCategories),
      db.select({ owner: productFootprints.catalogId }).from(productFootprints),
      db.select({ owner: stockroomBins.storeId }).from(stockroomBins),
      db.select({ owner: productLocations.storeId }).from(productLocations),
      db.select({ owner: storeProducts.storeId }).from(storeProducts),
    ] as const);
    const own = [await catalogOf(a), await catalogOf(a), await catalogOf(a), a, a, a];
    [p, c, f, s, l, sp].forEach((rows, i) => {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.owner === own[i])).toBe(true);
    });
  });

  it("refuses to write a product into another store", async () => {
    const a = await makeStore("rls-write-a");
    const b = await makeStore("rls-write-b");
    const fb = await seedStoreFixtures(b);
    expect(await dbRefusal(withStore(a, [
        db.insert(products).values({ catalogId: await catalogOf(b), name: "Smuggled", styleNumber: "X-1", categoryId: fb.categoryId, color: "Red" }),
      ]))).toMatch(/row-level security policy for table "products"/);
  });
});

describe("store-scoped keys", () => {
  it("refuses a product pointing at another store's category", async () => {
    const a = await makeStore("fk-a");
    const b = await makeStore("fk-b");
    const fb = await seedStoreFixtures(b);
    expect(await dbRefusal(db.insert(products).values({ catalogId: await catalogOf(a), name: "Crossed", styleNumber: "X-2", categoryId: fb.categoryId, color: "Red" }))).toMatch(/"products_category_fk"/);
  });

  it("refuses a location on another store's face", async () => {
    const a = await makeStore("fk-face-a");
    const b = await makeStore("fk-face-b");
    const fa = await seedStoreFixtures(a);
    const fb = await seedStoreFixtures(b);
    expect(await dbRefusal(db.insert(productLocations).values({ storeId: a, productId: fa.productId, presentation: "side_hung", faceId: fb.faceId, col: 0, row: 0, colSpan: 1, rowSpan: 1 }))).toMatch(/"product_locations_face_fk"/);
  });

  it("deleting a category deletes its products and their carried rows, once their places are gone", async () => {
    const a = await makeStore("cascade");
    const fa = await seedStoreFixtures(a);
    // The place points at the carried row with restrict (0.7.3): a category delete is refused while one is placed, and app code removes places first.
    expect(await dbRefusal(db.delete(productCategories).where(eq(productCategories.id, fa.categoryId)))).toMatch(/"product_locations_product_fk"/);
    await db.delete(productLocations).where(eq(productLocations.id, fa.locationId));
    await db.delete(productCategories).where(eq(productCategories.id, fa.categoryId));
    expect(await db.select().from(products).where(eq(products.id, fa.productId))).toEqual([]);
    expect(await db.select().from(storeProducts).where(eq(storeProducts.productId, fa.productId))).toEqual([]);
    expect(await db.select().from(productLocations).where(eq(productLocations.id, fa.locationId))).toEqual([]);
  });
});

describe("location shape", () => {
  it("refuses a location with both a face and a bin", async () => {
    const a = await makeStore("shape-both");
    const fa = await seedStoreFixtures(a);
    expect(await dbRefusal(db.insert(productLocations).values({ storeId: a, productId: fa.productId, presentation: "side_hung", faceId: fa.faceId, col: 0, row: 0, colSpan: 1, rowSpan: 1, binId: fa.binId }))).toMatch(/"product_locations_shape"/);
  });

  it("refuses a location with neither", async () => {
    const a = await makeStore("shape-none");
    const fa = await seedStoreFixtures(a);
    expect(await dbRefusal(db.insert(productLocations).values({ storeId: a, productId: fa.productId, presentation: "side_hung" }))).toMatch(/"product_locations_shape"/);
  });

  it("accepts a bin location", async () => {
    const a = await makeStore("shape-bin");
    const fa = await seedStoreFixtures(a);
    await expect(db.insert(productLocations).values({ storeId: a, productId: fa.productId, presentation: "folded", binId: fa.binId })).resolves.toBeDefined();
  });
});

describe("search text", () => {
  it("is the lowercased name, style number and color", async () => {
    const a = await makeStore("search-text");
    const fa = await seedStoreFixtures(a, "High-Rise Pant");
    const [row] = await db.select({ text: products.searchText }).from(products).where(eq(products.id, fa.productId));
    // No brand: its empty slot leaves a second space, which trigram matching ignores.
    expect(row.text).toBe(`high-rise pant  ${fa.styleNumber.toLowerCase()} black`);
  });

  it("includes the brand, after the name", async () => {
    const a = await makeStore("search-brand");
    const fa = await seedStoreFixtures(a, "High-Rise Pant");
    await db.update(products).set({ brand: "Levi's" }).where(eq(products.id, fa.productId));
    const [row] = await db.select({ text: products.searchText }).from(products).where(eq(products.id, fa.productId));
    expect(row.text).toBe(`high-rise pant levi's ${fa.styleNumber.toLowerCase()} black`);
  });

  it("allows two products with no style number in one store, and still refuses a duplicate style", async () => {
    const a = await makeStore("search-nulls");
    const fa = await seedStoreFixtures(a);
    const catalogId = await catalogOf(a);
    await db.insert(products).values([
      { catalogId, name: "Tee", styleNumber: null, categoryId: fa.categoryId, color: "Red" },
      { catalogId, name: "Hoodie", styleNumber: null, categoryId: fa.categoryId, color: "Grey" },
    ]);
    expect(await dbRefusal(db.insert(products).values({ catalogId, name: "Copy", styleNumber: fa.styleNumber.toLowerCase(), categoryId: fa.categoryId, color: "Red" }))).toMatch(/"products_style_unique"/);
  });

  it("has the trigram extension", async () => {
    const result = await db.execute(sql`select extname from pg_extension where extname = 'pg_trgm'`);
    expect(result.rows).toHaveLength(1);
  });
});
