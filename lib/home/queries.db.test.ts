// Home's own reads against the dev database: the latest publishes (newest first, five at most, this
// store's only) and the product counts, "not placed" through the Products filter's own SQL.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramVersions, planograms, productLocations, products, productStyles, storeProducts } from "@/db/schema";
import { addFixture, addProduct } from "@/lib/planograms/test-planograms";
import { search } from "@/lib/products/queries";
import { searchInput } from "@/lib/products/schemas";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

import { homeReads } from "./queries";

afterAll(dropStores);

/** A fixture with a planogram and `times.length` published versions, version n at times[n-1]. */
async function publish(store: string, name: string, publishedBy: string, times: string[]): Promise<string> {
  const { fixtureId } = await addFixture(store, { name });
  const id = randomUUID();
  await db.insert(planograms).values({ id, storeId: store, fixtureId, publishedVersion: times.length });
  await db.insert(planogramVersions).values(times.map((t, i) => ({ storeId: store, planogramId: id, number: i + 1, publishedAt: new Date(t), publishedByName: publishedBy, placements: [] })));
  return fixtureId;
}

describe("homeReads recentPublishes", () => {
  it("lists the newest publish first, with the fixture, version and publisher", async () => {
    const store = await makeStore("home-pub");
    const a = await publish(store, "Rack A", "Pat", ["2026-11-01T10:00:00Z", "2026-11-05T10:00:00Z"]);
    const b = await publish(store, "Rack B", "Sam", ["2026-11-03T10:00:00Z"]);
    const { recentPublishes } = await homeReads(store);
    expect(recentPublishes.map((r) => [r.fixtureId, r.fixtureName, r.version, r.publisherName])).toEqual([
      [a, "Rack A", 2, "Pat"],
      [b, "Rack B", 1, "Sam"],
      [a, "Rack A", 1, "Pat"],
    ]);
    expect(recentPublishes[0].publishedAt).toEqual(new Date("2026-11-05T10:00:00Z"));
  });

  it("breaks a tie in time by the higher version number", async () => {
    const store = await makeStore("home-tie");
    await publish(store, "Rack A", "Pat", ["2026-11-01T10:00:00Z", "2026-11-01T10:00:00Z"]);
    expect((await homeReads(store)).recentPublishes.map((r) => r.version)).toEqual([2, 1]);
  });

  it("returns five at most and never another store's publish", async () => {
    const store = await makeStore("home-limit");
    const other = await makeStore("home-limit-other");
    for (let i = 0; i < 7; i++) await publish(store, `Rack ${i}`, "Pat", [`2026-11-0${i + 1}T10:00:00Z`]);
    await publish(other, "Secret rack", "Eve", ["2026-11-10T10:00:00Z"]);
    const { recentPublishes } = await homeReads(store);
    expect(recentPublishes.map((r) => r.fixtureName)).toEqual(["Rack 6", "Rack 5", "Rack 4", "Rack 3", "Rack 2"]);
    expect((await homeReads(other)).recentPublishes.map((r) => r.fixtureName)).toEqual(["Secret rack"]);
  });

  it("is empty for a store that has published nothing", async () => {
    expect((await homeReads(await makeStore("home-none"))).recentPublishes).toEqual([]);
  });
});

describe("homeReads counts", () => {
  it("counts every product, and as not placed only those with no floor or stockroom location", async () => {
    const store = await makeStore("home-count");
    const { categoryId, binId } = await seedStoreFixtures(store); // placed on a table top
    const inBin = await addProduct(store, categoryId, "Bin Tee");
    await db.insert(productLocations).values({ storeId: store, productId: inBin, presentation: "folded", binId });
    await addProduct(store, categoryId, "Loose Tee");
    expect(await homeReads(store, { soldOut: false, unplaced: true })).toMatchObject({ productCount: 3, unplacedCount: 1 });
  });

  it("does not count another store's products", async () => {
    const store = await makeStore("home-count-a");
    const other = await makeStore("home-count-b");
    const { categoryId } = await seedStoreFixtures(other);
    await addProduct(other, categoryId, "Theirs");
    expect(await homeReads(store, { soldOut: false, unplaced: true })).toMatchObject({ productCount: 0, unplacedCount: 0 });
    expect(await homeReads(other, { soldOut: false, unplaced: true })).toMatchObject({ productCount: 2, unplacedCount: 1 });
    expect((await homeReads(other)).unplacedCount).toBeNull();
  });
});

describe("homeReads soldOutCount (0.7.0.9)", () => {
  const status = (id: string, value: "sold_out" | "on_sale") => db.update(storeProducts).set({ status: value }).where(eq(storeProducts.productId, id));
  const floor = (store: string, productId: string, faceId: string, col: number) =>
    db.insert(productLocations).values({ storeId: store, productId, presentation: "folded", faceId, col, row: 0, colSpan: 1, rowSpan: 1 });

  it("counts sold-out products with a floor location once each, not bins, not unplaced, not other statuses", async () => {
    const store = await makeStore("home-sold");
    const { categoryId, faceId, binId } = await seedStoreFixtures(store); // In stock, on a table top
    const soldFloor = await addProduct(store, categoryId, "Sold Floor");
    await status(soldFloor, "sold_out");
    await floor(store, soldFloor, faceId, 2);
    await floor(store, soldFloor, faceId, 3); // two floor places, one product
    const soldBin = await addProduct(store, categoryId, "Sold Bin");
    await status(soldBin, "sold_out");
    await db.insert(productLocations).values({ storeId: store, productId: soldBin, presentation: "folded", binId });
    await status(await addProduct(store, categoryId, "Sold Loose"), "sold_out");
    const sale = await addProduct(store, categoryId, "Sale Floor");
    await status(sale, "on_sale");
    await floor(store, sale, faceId, 4);
    expect((await homeReads(store, { soldOut: true })).soldOutCount).toBe(1);
  });

  it("is never another store's, and is not read (null) unless asked", async () => {
    const store = await makeStore("home-sold-a");
    const other = await makeStore("home-sold-b");
    const theirs = await seedStoreFixtures(other);
    await status(theirs.productId, "sold_out");
    expect((await homeReads(store, { soldOut: true })).soldOutCount).toBe(0);
    expect((await homeReads(other, { soldOut: true })).soldOutCount).toBe(1);
    expect((await homeReads(other)).soldOutCount).toBeNull();
  });
});

describe("homeReads soldOutList and onSale (0.8.5)", () => {
  const setStatus = (id: string, value: "sold_out" | "on_sale" | "in_stock", at?: string) => db.update(storeProducts).set({ status: value, ...(at ? { updatedAt: new Date(at) } : {}) }).where(eq(storeProducts.productId, id));

  it("counts every carried sold-out product (placed or not), lists the latest five first, and agrees with the Products filter's status", async () => {
    const store = await makeStore("home-list");
    const { categoryId, productId } = await seedStoreFixtures(store);
    await setStatus(productId, "sold_out", "2026-11-01T10:00:00Z");
    for (let i = 0; i < 6; i++) await setStatus(await addProduct(store, categoryId, `Tee ${i}`), "sold_out", `2026-11-0${i + 2}T10:00:00Z`);
    await setStatus(await addProduct(store, categoryId, "Fine"), "in_stock");
    const { soldOutList, onSale } = await homeReads(store, { soldOut: false, soldOutList: true });
    expect(soldOutList?.count).toBe(7);
    expect(soldOutList?.rows.map((r) => r.name)).toEqual(["Tee 5", "Tee 4", "Tee 3", "Tee 2", "Tee 1"]);
    expect(soldOutList?.rows[0]).toMatchObject({ color: expect.any(String) });
    expect(onSale).toBeNull();
  });

  it("counts and lists on-sale products, never another store's, and reads nothing unless asked", async () => {
    const store = await makeStore("home-sale-a");
    const other = await makeStore("home-sale-b");
    const mine = await seedStoreFixtures(store);
    const theirs = await seedStoreFixtures(other);
    await setStatus(mine.productId, "on_sale");
    await setStatus(theirs.productId, "on_sale");
    await setStatus(await addProduct(other, theirs.categoryId, "Theirs 2"), "on_sale");
    const read = await homeReads(store, { soldOut: false, onSale: true });
    expect(read.onSale).toMatchObject({ count: 1, rows: [{ id: mine.productId }] });
    expect((await homeReads(other, { soldOut: false, onSale: true })).onSale?.count).toBe(2);
    expect(read.soldOutList).toBeNull();
    const none = await homeReads(store);
    expect([none.onSale, none.soldOutList]).toEqual([null, null]);
  });

  it("counts one per style, as the Products list does, when a style has several colorways", async () => {
    const store = await makeStore("home-styles");
    const { categoryId } = await seedStoreFixtures(store);
    const [{ catalogId }] = await db.select({ catalogId: storeProducts.catalogId }).from(storeProducts).where(eq(storeProducts.storeId, store)).limit(1);
    const [style] = await db.insert(productStyles).values({ catalogId, name: "Linen tee", styleNumber: "L-1" }).returning({ id: productStyles.id });
    for (const [i, color] of ["Navy", "Sand"].entries()) {
      const [row] = await db.insert(products).values({ catalogId, categoryId, name: "Linen tee", color, styleId: style.id, colorwayPosition: i }).returning({ id: products.id });
      await db.insert(storeProducts).values({ storeId: store, catalogId, productId: row.id, status: "sold_out" });
    }
    const read = await homeReads(store, { soldOut: false, soldOutList: true });
    const listed = await search(store, searchInput.parse({ statuses: ["sold_out"] }));
    expect(listed.total).toBe(1);
    expect(read.soldOutList?.count).toBe(listed.total);
  });
});
