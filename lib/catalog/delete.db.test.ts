// 0.7.3 C4: a company's deletes (spec §2.4, §4.2, §8 Keys). Plain delete and category delete are refused
// while anything is placed; force delete removes the places in every store, then the product, with one event.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyEvents, planogramAdjustmentChanges, planogramPlacements, productCategories, productLocations, products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { deleteCatalogCategory, deleteCatalogProduct, forceDeleteCatalogProduct, forceDeleteReach, nameMismatchText, placedProductText } from "./delete";
import { carryAndPlace, companyStoreWithPlanogram, placeEverywhere } from "./test-catalog";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** A company with two stores that both place the first store's first product (store 1 also has a placement and a change). */
async function placedInTwoStores(label: string) {
  const { id: companyId, ownerId } = await makeCompany(label);
  const one = await companyStoreWithPlanogram(companyId, null, `${label}-1`);
  await placeEverywhere(one);
  const two = await carryAndPlace(companyId, one.f.productId, `${label}-2`);
  const actor = { userId: ownerId, name: "Ana" };
  return { companyId, one, two, actor, scope: { companyId, catalogId: one.catalogId, actor } };
}

const stillThere = async (id: string) => (await db.select().from(products).where(eq(products.id, id))).length === 1;

describe("plain delete", () => {
  it("is refused while any store has the product placed, naming how many", async () => {
    const t = await placedInTwoStores("del-placed");
    const out = await deleteCatalogProduct(t.one.catalogId, t.one.f.productId, 1);
    expect(out).toEqual({ status: "placed", stores: 2, message: "Placed in 2 stores. Stores must stop carrying it first, or use Force delete." });
    expect(placedProductText(1)).toBe("Placed in 1 store. Stores must stop carrying it first, or use Force delete.");
    expect(await stillThere(t.one.f.productId)).toBe(true);
  });

  it("succeeds when it is only carried, taking the carried rows with it", async () => {
    const { id: companyId } = await makeCompany("del-carried");
    const s = await companyStoreWithPlanogram(companyId, null, "del-carried");
    // The second product is carried by the store but placed nowhere.
    expect(await deleteCatalogProduct(s.catalogId, s.otherProductId, 1)).toEqual({ status: "saved", imagePath: null });
    expect(await stillThere(s.otherProductId)).toBe(false);
    expect(await db.select().from(storeProducts).where(eq(storeProducts.productId, s.otherProductId))).toEqual([]);
    expect(await stillThere(s.f.productId)).toBe(true);
  });

  it("answers a stale version with conflict, another catalog's id with not-found", async () => {
    const { id: companyId } = await makeCompany("del-stale");
    const s = await companyStoreWithPlanogram(companyId, null, "del-stale");
    expect(await deleteCatalogProduct(s.catalogId, s.otherProductId, 9)).toEqual({ status: "conflict" });
    expect(await deleteCatalogProduct(s.catalogId, randomUUID(), 1)).toEqual({ status: "not-found" });
    expect(await stillThere(s.otherProductId)).toBe(true);
  });
});

describe("category delete", () => {
  it("is refused while any of its products is placed anywhere", async () => {
    const t = await placedInTwoStores("cat-placed");
    const out = await deleteCatalogCategory(t.one.catalogId, t.one.f.categoryId, 1, 2);
    expect(out).toMatchObject({ status: "placed", stores: 2 });
    expect(out.status === "placed" && out.message).toBe("Products in this category are placed in 2 stores. Stores must stop carrying them first, or use Force delete on each product.");
    expect((await db.select().from(productCategories).where(eq(productCategories.id, t.one.f.categoryId))).length).toBe(1);
  });

  it("goes with its products and their carried rows when none is placed", async () => {
    const { id: companyId } = await makeCompany("cat-free");
    const s = await companyStoreWithPlanogram(companyId, null, "cat-free");
    // Take the first product's place away, leaving both only carried.
    await db.delete(productLocations).where(eq(productLocations.storeId, s.store));
    expect(await deleteCatalogCategory(s.catalogId, s.f.categoryId, 1, 5)).toEqual({ status: "count-changed", count: 2 });
    expect(await deleteCatalogCategory(s.catalogId, s.f.categoryId, 1, 2)).toEqual({ status: "saved", imagePaths: [] });
    expect(await db.select().from(storeProducts).where(eq(storeProducts.storeId, s.store))).toEqual([]);
    expect(await stillThere(s.f.productId)).toBe(false);
  });
});

describe("force delete", () => {
  it("reports its reach for the confirm", async () => {
    const t = await placedInTwoStores("force-reach");
    // Store 1: a placement and an adjustment (same planogram) and a location; store 2: a placement and a location.
    expect(await forceDeleteReach(t.one.catalogId, t.one.f.productId)).toMatchObject({ stores: 2, planograms: 2, locations: 2 });
    expect(await forceDeleteReach(t.one.catalogId, randomUUID())).toBeNull();
  });

  it("removes the places in every store, the product, and writes one event", async () => {
    const t = await placedInTwoStores("force-all");
    const name = `Pant force-all-1`;
    const keep = t.one.otherProductId;
    const events = async () => (await db.select().from(companyEvents).where(eq(companyEvents.companyId, t.companyId))).filter((e) => e.event === "product_force_deleted");

    const out = await forceDeleteCatalogProduct(t.scope, t.one.f.productId, 1, `  ${name.toUpperCase()} `);
    expect(out).toMatchObject({ status: "saved", reach: { stores: 2, planograms: 2, locations: 2 } });

    expect(await stillThere(t.one.f.productId)).toBe(false);
    for (const store of [t.one.store, t.two.store]) {
      expect(await db.select().from(productLocations).where(eq(productLocations.storeId, store))).toEqual([]);
      expect(await db.select().from(planogramPlacements).where(eq(planogramPlacements.storeId, store))).toEqual([]);
      expect(await db.select().from(planogramAdjustmentChanges).where(eq(planogramAdjustmentChanges.storeId, store))).toEqual([]);
    }
    expect(await db.select().from(storeProducts).where(eq(storeProducts.productId, t.one.f.productId))).toEqual([]);
    // Other products of the company stay.
    expect(await stillThere(keep)).toBe(true);
    const logged = await events();
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ actorName: "Ana", detail: { product: name, stores: 2 } });
  });

  it("refuses a wrong typed name and removes nothing", async () => {
    const t = await placedInTwoStores("force-name");
    const out = await forceDeleteCatalogProduct(t.scope, t.one.f.productId, 1, "something else");
    expect(out).toEqual({ status: "name-mismatch", message: nameMismatchText });
    expect(await stillThere(t.one.f.productId)).toBe(true);
    expect((await db.select().from(productLocations).where(eq(productLocations.storeId, t.two.store))).length).toBe(1);
    expect((await db.select().from(companyEvents).where(eq(companyEvents.companyId, t.companyId))).filter((e) => e.event === "product_force_deleted")).toEqual([]);
  });

  it("a stale version removes nothing, places and event included", async () => {
    const t = await placedInTwoStores("force-stale");
    expect(await forceDeleteCatalogProduct(t.scope, t.one.f.productId, 7, "pant force-stale-1")).toEqual({ status: "conflict" });
    expect((await db.select().from(productLocations).where(eq(productLocations.storeId, t.two.store))).length).toBe(1);
  });

  it("never reaches another company's product, even by id", async () => {
    const t = await placedInTwoStores("force-theirs");
    const other = await placedInTwoStores("force-theirs-other");
    const out = await forceDeleteCatalogProduct(other.scope, t.one.f.productId, 1, "pant force-theirs-1");
    expect(out).toEqual({ status: "not-found" });
    expect(await stillThere(t.one.f.productId)).toBe(true);
  });
});
