// Search and the Locator's reads against the dev database (spec §11): typo
// tolerance, ranking, filters, the trigram index, labels, and store isolation.

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { fixtures, productCategories, productLocations, products, storeProducts, tableSets } from "@/db/schema";

import { locationsFor } from "./locations";
import { WORD_SIMILARITY_THRESHOLD, listCategories, productDetail, search, searchProducts } from "./queries";
import { searchInput } from "./schemas";
import { catalogOf, dropStores, makeStore, seedStoreFixtures, type StoreFixtures } from "./test-stores";

let a: string;
let b: string;
let fa: StoreFixtures;
let fb: StoreFixtures;

const input = (over: Record<string, unknown> = {}) => searchInput.parse(over);

beforeAll(async () => {
  a = await makeStore("query-a");
  b = await makeStore("query-b");
  fa = await seedStoreFixtures(a, "High-Rise Pant");
  fb = await seedStoreFixtures(b, "High-Rise Pant");
  const [tees] = await db.insert(productCategories).values({ catalogId: await catalogOf(a), name: "Tees" }).returning({ id: productCategories.id });
  // Its own id from the insert: a lookup by style number alone could find another store's RT-1
  // (a run that crashed before dropping its stores), and the location insert then fails.
  const [rise, pocketTee] = await db
    .insert(products)
    .values([
      { catalogId: await catalogOf(a), name: "Rise Tee", styleNumber: "RT-1", categoryId: tees.id, color: "White" },
      { catalogId: await catalogOf(a), name: "Pocket Tee", styleNumber: "PT-1", categoryId: tees.id, color: "Navy" },
    ])
    .returning({ id: products.id });
  await db.insert(storeProducts).values([
    { storeId: a, catalogId: await catalogOf(a), productId: rise.id, status: "sold_out" },
    { storeId: a, catalogId: await catalogOf(a), productId: pocketTee.id, status: "in_stock" },
  ]);
  await db.insert(productLocations).values({ storeId: a, productId: rise.id, presentation: "folded", binId: fa.binId });
});

afterAll(dropStores);

describe("searchProducts", () => {
  it("finds a product through typos and missing letters", async () => {
    const rows = await searchProducts(a, input({ q: "hi rise pnt" }));
    expect(rows[0]?.name).toBe("High-Rise Pant");
  });

  it("ranks the closest match first", async () => {
    const rows = await searchProducts(a, input({ q: "rise tee" }));
    expect(rows[0]?.name).toBe("Rise Tee");
  });

  it("matches the category name", async () => {
    const rows = await searchProducts(a, input({ q: "tees" }));
    expect(rows.map((r) => r.name).sort()).toEqual(["Pocket Tee", "Rise Tee"]);
  });

  it("matches the style number", async () => {
    expect((await searchProducts(a, input({ q: "pt-1" })))[0]?.name).toBe("Pocket Tee");
  });

  it("finds a product by its brand, and by its name when it has no style number", async () => {
    const c = await makeStore("query-brand");
    const seeded = await seedStoreFixtures(c, "Wide-Leg Trouser");
    await db.update(products).set({ brand: "Marlow", styleNumber: null }).where(eq(products.id, seeded.productId));
    expect((await searchProducts(c, input({ q: "marlow" })))[0]?.name).toBe("Wide-Leg Trouser");
    expect((await searchProducts(c, input({ q: "wide-leg trouser" })))[0]?.name).toBe("Wide-Leg Trouser");
  });

  it("never sees another store's products", async () => {
    const rows = await searchProducts(a, input({ q: "high rise pant" }));
    expect(rows.map((r) => r.id)).not.toContain(fb.productId);
    expect(rows[0].id).toBe(fa.productId);
  });

  it("browses by name when the text is too short or only punctuation", async () => {
    for (const q of ["", "a", "%%", "'_"]) {
      const rows = await searchProducts(a, input({ q }));
      expect(rows.map((r) => r.name)).toEqual(["High-Rise Pant", "Pocket Tee", "Rise Tee"]);
    }
  });

  it("treats quotes and wildcards as plain text", async () => {
    await expect(searchProducts(a, input({ q: "pant'; drop table products; --" }))).resolves.toBeDefined();
    await expect(searchProducts(a, input({ q: "100%_off" }))).resolves.toBeDefined();
  });

  it("filters by status, color and place", async () => {
    expect((await searchProducts(a, input({ statuses: ["sold_out"] }))).map((r) => r.name)).toEqual(["Rise Tee"]);
    expect((await searchProducts(a, input({ colors: ["navy"] }))).map((r) => r.name)).toEqual(["Pocket Tee"]);
    expect((await searchProducts(a, input({ places: ["floor"] }))).map((r) => r.name)).toEqual(["High-Rise Pant"]);
    expect((await searchProducts(a, input({ places: ["stockroom"] }))).map((r) => r.name)).toEqual(["Rise Tee"]);
    expect((await searchProducts(a, input({ places: ["unplaced"] }))).map((r) => r.name)).toEqual(["Pocket Tee"]);
  });

  it("sorts by name, newest added and recently updated, ties by name", async () => {
    expect((await searchProducts(a, input())).map((r) => r.name)).toEqual(["High-Rise Pant", "Pocket Tee", "Rise Tee"]);
    const [pocket] = await db.select({ id: products.id }).from(products).where(and(eq(products.catalogId, await catalogOf(a)), eq(products.styleNumber, "PT-1")));
    const day = (n: number) => new Date(Date.UTC(2026, 9, n));
    // Rise Tee and the pant tie on both dates, so name decides between them.
    // "Updated" is the later of the product's and the carried row's (a status change moves the latter), so pin both.
    await db.update(storeProducts).set({ updatedAt: day(1) }).where(eq(storeProducts.storeId, a));
    await db.update(products).set({ updatedAt: day(20), createdAt: day(1) }).where(eq(products.id, pocket.id));
    await db.update(products).set({ updatedAt: day(10), createdAt: day(5) }).where(and(eq(products.catalogId, await catalogOf(a)), eq(products.styleNumber, "RT-1")));
    await db.update(products).set({ updatedAt: day(10), createdAt: day(5) }).where(eq(products.id, fa.productId));
    expect((await searchProducts(a, input({ sort: "updated" }))).map((r) => r.name)).toEqual(["Pocket Tee", "High-Rise Pant", "Rise Tee"]);
    expect((await searchProducts(a, input({ sort: "added" }))).map((r) => r.name)).toEqual(["High-Rise Pant", "Rise Tee", "Pocket Tee"]);
  });

  it("pages with an offset without repeating or skipping, and counts them all", async () => {
    const first = await search(a, input({ sort: "name" }), 2);
    const next = await search(a, input({ sort: "name", offset: 2 }), 2);
    expect(first.total).toBe(3);
    expect(next.total).toBe(3);
    expect([...first.results, ...next.results].map((r) => r.name)).toEqual(["High-Rise Pant", "Pocket Tee", "Rise Tee"]);
  });

  it("uses the trigram index", async () => {
    // As the owner, so row-level security's store filter does not give the planner a cheaper btree.
    const [, , , plan] = await db.batch([
      db.execute(sql`set local enable_seqscan = off`),
      db.execute(sql`set local enable_indexscan = off`),
      db.execute(sql`select set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`),
      db.execute(sql`explain select id from products where ${"pant"} <% search_text`),
    ] as const);
    expect(JSON.stringify(plan.rows)).toContain("products_search_trgm");
  });
});

describe("locations", () => {
  it("labels floor and bin locations and returns the face grid", async () => {
    const [floor] = await locationsFor(a, [fa.productId]);
    expect(floor).toMatchObject({ label: "Front table 1 · Left · Middle", detail: "0–1 ft from left · 0–2 ft from back", presentation: "folded" });
    expect(floor.floor).toEqual({ fixtureId: fa.fixtureId, faceId: fa.faceId, grid: { columns: 6, rows: 3 }, cells: { col: 0, row: 0, colSpan: 2, rowSpan: 2 } });
    const { results } = await search(a, input({ q: "rise tee" }));
    expect(results[0].locations[0]).toMatchObject({ label: "Stockroom, bin B-12", floor: null });
  });

  it("counts every match, not just the page shown", async () => {
    const page = await search(a, input({ q: "" }), 1);
    expect(page.results).toHaveLength(1);
    expect(page.total).toBeGreaterThan(1);
  });

  it("counts only the matches of a filtered search, not every product", async () => {
    const byText = await search(a, input({ q: "tees" }), 1);
    expect(byText.results).toHaveLength(1);
    expect(byText.total).toBe(2);
    const byStatus = await search(a, input({ statuses: ["in_stock"] }), 1);
    expect(byStatus.results).toHaveLength(1);
    expect(byStatus.total).toBe(2);
  });

  it("reads a back lower table from its outer edge, and keeps the stored cells for the grid", async () => {
    // Front table 1's top (6 x 3) becomes the back lower of a set; its pant sits at the stored back-left.
    const upperId = randomUUID();
    await db.insert(fixtures).values({ id: upperId, storeId: a, type: "table", name: "Upper", x: 100, y: 200, width: 72, depth: 36 });
    const setId = randomUUID();
    await db.insert(tableSets).values({ id: setId, storeId: a, upperFixtureId: upperId });
    await db.update(fixtures).set({ tableSetId: setId, setSide: "back" }).where(eq(fixtures.id, fa.fixtureId));
    try {
      const [floor] = await locationsFor(a, [fa.productId]);
      expect(floor).toMatchObject({ label: "Front table 1 · Right · Front", detail: "2–3 ft from left · 1–3 ft from back" });
      expect(floor.floor?.cells).toEqual({ col: 0, row: 0, colSpan: 2, rowSpan: 2 });
    } finally {
      await db.update(fixtures).set({ tableSetId: null, setSide: null }).where(eq(fixtures.id, fa.fixtureId));
    }
  });

  it("returns nothing for no ids or another store's ids", async () => {
    expect(await locationsFor(a, [])).toEqual([]);
    const other = await searchProducts(b, input({ q: "high rise pant" }));
    expect(await locationsFor(a, [other[0].id])).toEqual([]);
  });
});

describe("productDetail and categories", () => {
  it("loads a product with its category and locations", async () => {
    const detail = await productDetail(a, fa.productId);
    expect(detail?.category.name).toBe("Pants");
    expect(detail?.overrides).toEqual({});
    expect(detail?.locations).toHaveLength(1);
  });

  it("returns null for another store's product or a missing id", async () => {
    const other = await searchProducts(b, input({ q: "high rise pant" }));
    expect(await productDetail(a, other[0].id)).toBeNull();
    expect(await productDetail(a, randomUUID())).toBeNull();
  });

  it("counts each category's products", async () => {
    const categories = await listCategories(a);
    expect(categories.map((c) => [c.name, c.productCount])).toEqual([["Pants", 1], ["Tees", 2]]);
  });
});
