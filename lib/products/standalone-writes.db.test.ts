// 0.7.3 standalone parity (plan C3a): places point at a store's carried row with restrict, so a
// standalone store's product and category deletes remove the places first, as the old cascade did.
// Status is a store's own: one store's change never reaches another store of the same company.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramAdjustmentChanges, planogramPlacements, productLocations, products, storeProducts } from "@/db/schema";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dropPeople } from "@/lib/access/test-roles";
import { addAdjustment, change, storeWithPlanogram } from "@/lib/planograms/test-adjustments";

import { deleteCategory } from "./category-write";
import { search, searchProducts } from "./queries";
import { searchInput } from "./schemas";
import { catalogOf, dropStores, productCount, seedStoreFixtures } from "./test-stores";
import { deleteProduct, productStatus, setProductStatus } from "./write";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const input = (over: Record<string, unknown> = {}) => searchInput.parse(over);

/** A planogram placement and an adjustment change on the store's product, besides the location the fixtures already give it. */
async function placeEverywhere(s: Awaited<ReturnType<typeof storeWithPlanogram>>) {
  await db.insert(planogramPlacements).values({
    id: randomUUID(), storeId: s.store, planogramId: s.planogramId, faceId: s.f.faceId, productId: s.f.productId,
    presentation: "folded", col: 3, row: 0, colSpan: 2, rowSpan: 2,
  });
  const adjustmentId = await addAdjustment(s);
  await db.insert(planogramAdjustmentChanges).values(change(s, adjustmentId));
  return adjustmentId;
}

const placesOf = async (store: string) => ({
  locations: (await db.select().from(productLocations).where(eq(productLocations.storeId, store))).length,
  placements: (await db.select().from(planogramPlacements).where(eq(planogramPlacements.storeId, store))).length,
  changes: (await db.select().from(planogramAdjustmentChanges).where(eq(planogramAdjustmentChanges.storeId, store))).length,
});

describe("standalone deletes", () => {
  it("deleting a placed product removes its places and the product, and leaves other stores alone", async () => {
    const s = await storeWithPlanogram("sa-del-product");
    const other = await storeWithPlanogram("sa-del-product-other");
    await placeEverywhere(s);
    await placeEverywhere(other);
    expect(await placesOf(s.store)).toEqual({ locations: 1, placements: 1, changes: 1 });
    const otherBefore = await placesOf(other.store);

    expect(await deleteProduct(s.store, s.f.productId, 1)).toMatchObject({ status: "saved" });

    expect(await db.select().from(products).where(eq(products.id, s.f.productId))).toEqual([]);
    expect(await db.select().from(storeProducts).where(eq(storeProducts.productId, s.f.productId))).toEqual([]);
    // The places are gone; the store's other product (the replacement) is still carried.
    expect(await placesOf(s.store)).toEqual({ locations: 0, placements: 0, changes: 0 });
    expect(await productCount(s.store)).toBe(1);
    expect(await placesOf(other.store)).toEqual(otherBefore);
    expect(await productCount(other.store)).toBe(2);
  });

  it("a stale version deletes nothing, places included", async () => {
    const s = await storeWithPlanogram("sa-del-stale");
    await placeEverywhere(s);
    expect(await deleteProduct(s.store, s.f.productId, 9)).toEqual({ status: "conflict" });
    expect(await placesOf(s.store)).toEqual({ locations: 1, placements: 1, changes: 1 });
    expect(await productCount(s.store)).toBe(2);
  });

  it("deleting a category with placed products removes the places, then the products", async () => {
    const s = await storeWithPlanogram("sa-del-category");
    const other = await storeWithPlanogram("sa-del-category-other");
    await placeEverywhere(s);
    await placeEverywhere(other);
    const otherBefore = await placesOf(other.store);

    // Both of the store's products are in the category.
    expect(await deleteCategory(s.store, s.f.categoryId, 1, 2)).toMatchObject({ status: "saved" });

    expect(await productCount(s.store)).toBe(0);
    expect(await placesOf(s.store)).toEqual({ locations: 0, placements: 0, changes: 0 });
    expect(await placesOf(other.store)).toEqual(otherBefore);
    expect(await productCount(other.store)).toBe(2);
  });
});

describe("status belongs to the store", () => {
  it("a change in store A does not change store B's status for the same catalog product", async () => {
    const { id: companyId } = await makeCompany("sa-status");
    const a = (await makeCompanyStore(companyId, null, "sa-status-a")).store;
    const b = (await makeCompanyStore(companyId, null, "sa-status-b")).store;
    // The company catalog's product, carried by both stores (rows written as the owner).
    const f = await seedStoreFixtures(a);
    const catalogId = await catalogOf(a);
    expect(await catalogOf(b)).toBe(catalogId);
    await db.insert(storeProducts).values({ storeId: b, catalogId, productId: f.productId });

    expect(await setProductStatus(a, f.productId, 1, "in_stock", "sold_out")).toEqual({ status: "saved", version: 2 });

    expect(await productStatus(a, f.productId)).toBe("sold_out");
    expect(await productStatus(b, f.productId)).toBe("in_stock");
    const [bRow] = await db.select().from(storeProducts).where(eq(storeProducts.storeId, b));
    expect(bRow.version).toBe(1);
    // B's own write still works at its own version.
    expect(await setProductStatus(b, f.productId, 1, "in_stock", "on_sale")).toEqual({ status: "saved", version: 2 });
    expect(await productStatus(a, f.productId)).toBe("sold_out");
  });
});

describe("what a store reads", () => {
  it("lists only the products it carries, and the whole catalog says which are carried", async () => {
    const { id: companyId } = await makeCompany("sa-carried");
    const a = (await makeCompanyStore(companyId, null, "sa-carried-a")).store;
    const b = (await makeCompanyStore(companyId, null, "sa-carried-b")).store;
    const f = await seedStoreFixtures(a, "Carried By A");
    const catalogId = await catalogOf(a);
    const [notCarriedByA] = await db
      .insert(products)
      .values({ catalogId, name: "Only B Carries", styleNumber: `OB-${randomUUID().slice(0, 6)}`, categoryId: f.categoryId, color: "Red" })
      .returning({ id: products.id });
    await db.insert(storeProducts).values({ storeId: b, catalogId, productId: notCarriedByA.id });

    expect((await searchProducts(a, input())).map((r) => r.name)).toEqual(["Carried By A"]);
    expect((await searchProducts(b, input())).map((r) => r.name)).toEqual(["Only B Carries"]);
    expect((await search(a, input())).total).toBe(1);

    const whole = (await search(a, { ...input(), wholeCatalog: true })).results;
    expect(whole.map((r) => [r.name, r.carried, r.status])).toEqual([
      ["Carried By A", true, "in_stock"],
      // The screen's row has no status of its own for an uncarried product: it reads as in stock.
      ["Only B Carries", false, "in_stock"],
    ]);
  });

  it("prefers the store's own image over the product's", async () => {
    const s = await storeWithPlanogram("sa-image");
    await db.update(products).set({ imagePath: "p/catalog.webp" }).where(eq(products.id, s.f.productId));
    expect((await searchProducts(s.store, input())).find((r) => r.id === s.f.productId)?.imageKey).toBe("catalog.webp");
    await db.update(storeProducts).set({ imageOverride: "p/mine.webp" }).where(eq(storeProducts.productId, s.f.productId));
    expect((await searchProducts(s.store, input())).find((r) => r.id === s.f.productId)?.imageKey).toBe("mine.webp");
  });
});
