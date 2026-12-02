// 0.7.3 C4: a company store carries products from its company's catalog, and stops carrying them
// without touching other stores (spec §2.4, §4.1, §8 Keys).

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { catalogAssignments, companies, planogramAdjustmentChanges, planogramPlacements, productLocations, products, storeProfiles, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignProduct, unassignProduct } from "@/lib/catalog/assign";
import { carryAndPlace, companyStoreWithPlanogram, placeEverywhere } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { addAdjustment, change } from "@/lib/planograms/test-adjustments";

import { CARRY_ALL_MAX, carryAll, carryProduct, stopCarrying, stopCarryingReach } from "./carry";
import { dropStores, makeStore, seedStoreFixtures } from "./test-stores";
import { createProduct, updateProduct } from "./write";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** A catalog product nobody carries. */
async function loose(catalogId: string, categoryId: string, name: string): Promise<string> {
  const [row] = await db
    .insert(products)
    .values({ catalogId, name, styleNumber: `L-${randomUUID().slice(0, 6)}`, categoryId, color: "Red" })
    .returning({ id: products.id });
  return row.id;
}

const carriedBy = async (store: string, productId: string) =>
  (await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId)))).length === 1;

describe("carry", () => {
  it("carries a catalog product once, and again is a no-op", async () => {
    const { id: companyId } = await makeCompany("carry-once");
    const a = await companyStoreWithPlanogram(companyId, null, "carry-once-a");
    const b = (await makeCompanyStore(companyId, null, "carry-once-b")).store;
    const p = await loose(a.catalogId, a.f.categoryId, "Loose");
    expect(await carryProduct(b, p)).toEqual({ status: "carried" });
    expect(await carriedBy(b, p)).toBe(true);
    expect(await carryProduct(b, p)).toEqual({ status: "already" });
    expect(await carriedBy(a.store, p)).toBe(false);
  });

  it("makes an assigned row the store's own when it presses Carry, so un-assign leaves it", async () => {
    const { id: companyId } = await makeCompany("carry-own");
    const a = await companyStoreWithPlanogram(companyId, null, "carry-own-a");
    const b = (await makeCompanyStore(companyId, null, "carry-own-b")).store;
    const p = await loose(a.catalogId, a.f.categoryId, "Assigned");
    const actor = { userId: (await db.select({ id: companies.ownerUserId }).from(companies).where(eq(companies.id, companyId)))[0].id, companyId, scope: "all" as const };
    await assignProduct(a.catalogId, actor, [p], { kind: "all" });
    const by = async () => (await db.select({ by: storeProducts.carriedBy }).from(storeProducts).where(and(eq(storeProducts.storeId, b), eq(storeProducts.productId, p)))).map((r) => r.by);
    expect(await by()).toEqual(["assignment"]);
    expect(await carryProduct(b, p)).toEqual({ status: "carried" });
    expect(await by()).toEqual(["store"]);
    expect(await carryProduct(b, p)).toEqual({ status: "already" });
    await unassignProduct(a.catalogId, actor, p, { kind: "all" });
    expect(await by()).toEqual(["store"]);
  });

  it("refuses another catalog's product, as if it were missing", async () => {
    const { id: companyId } = await makeCompany("carry-other");
    const a = await companyStoreWithPlanogram(companyId, null, "carry-other-a");
    const stranger = await makeStore("carry-other-solo");
    const f = await seedStoreFixtures(stranger);
    expect(await carryProduct(a.store, f.productId)).toEqual({ status: "not-found" });
    expect(await carryAll(a.store, [f.productId])).toEqual({ status: "carried", count: 0 });
    expect(await carriedBy(a.store, f.productId)).toBe(false);
  });

  it("carry all takes the given ids in one go, counts only the new ones, and caps at 500", async () => {
    const { id: companyId } = await makeCompany("carry-all");
    const a = await companyStoreWithPlanogram(companyId, null, "carry-all-a");
    const b = (await makeCompanyStore(companyId, null, "carry-all-b")).store;
    const ids = [a.f.productId, await loose(a.catalogId, a.f.categoryId, "L1"), await loose(a.catalogId, a.f.categoryId, "L2")];
    expect(await carryProduct(b, ids[0])).toEqual({ status: "carried" });
    expect(await carryAll(b, ids)).toEqual({ status: "carried", count: 2 });
    expect(await carryAll(b, ids)).toEqual({ status: "carried", count: 0 });
    expect(await carryAll(b, [])).toEqual({ status: "carried", count: 0 });

    const c = (await makeCompanyStore(companyId, null, "carry-all-c")).store;
    const tooMany = await carryAll(c, Array.from({ length: CARRY_ALL_MAX + 1 }, () => randomUUID()));
    expect(tooMany).toMatchObject({ status: "too-many", max: 500 });
    expect(await carriedBy(c, ids[0])).toBe(false);
    // Exactly the cap is allowed.
    expect(await carryAll(c, Array.from({ length: CARRY_ALL_MAX }, () => randomUUID()))).toEqual({ status: "carried", count: 0 });
  });
});

describe("stop carrying", () => {
  it("removes this store's places and carried row only, and counts them first", async () => {
    const { id: companyId } = await makeCompany("stop-own");
    const mine = await companyStoreWithPlanogram(companyId, null, "stop-own-mine");
    await placeEverywhere(mine);
    const other = await carryAndPlace(companyId, mine.f.productId, "stop-own-other");

    expect(await stopCarryingReach(mine.store, mine.f.productId)).toEqual({ planograms: 1, locations: 1, assignedBy: null, hasStock: false });
    expect(await stopCarrying(mine.store, mine.f.productId)).toEqual({
      status: "stopped",
      removed: { locations: 1, placements: 1, changes: 1 },
      assignedBy: null,
      imageOverride: null,
    });

    expect(await carriedBy(mine.store, mine.f.productId)).toBe(false);
    expect(await carriedBy(mine.store, mine.otherProductId)).toBe(true);
    expect(await db.select().from(productLocations).where(eq(productLocations.storeId, mine.store))).toEqual([]);
    expect(await db.select().from(planogramAdjustmentChanges).where(eq(planogramAdjustmentChanges.storeId, mine.store))).toEqual([]);
    // The other store of the company still carries and places it.
    expect(await carriedBy(other.store, mine.f.productId)).toBe(true);
    expect((await db.select().from(planogramPlacements).where(eq(planogramPlacements.storeId, other.store))).length).toBe(1);
    expect((await db.select().from(productLocations).where(eq(productLocations.storeId, other.store))).length).toBe(1);
    expect(await stopCarrying(mine.store, mine.f.productId)).toEqual({ status: "not-found" });
  });

  it("reports hasStock when the store holds a stock number, and stopping wipes it", async () => {
    const { id: companyId } = await makeCompany("stop-stock");
    const s = await companyStoreWithPlanogram(companyId, null, "stop-stock");
    await db.update(storeProducts).set({ quantity: 6 }).where(and(eq(storeProducts.storeId, s.store), eq(storeProducts.productId, s.f.productId)));
    expect(await stopCarryingReach(s.store, s.f.productId)).toMatchObject({ hasStock: true });
    expect(await stopCarrying(s.store, s.f.productId)).toMatchObject({ status: "stopped" });
    expect(await carriedBy(s.store, s.f.productId)).toBe(false);
  });

  it("removes a change that names the product as the replacement", async () => {
    const { id: companyId } = await makeCompany("stop-replacement");
    const s = await companyStoreWithPlanogram(companyId, null, "stop-replacement");
    await db.insert(planogramAdjustmentChanges).values(change(s, await addAdjustment(s)));
    expect(await stopCarrying(s.store, s.otherProductId)).toMatchObject({ status: "stopped", removed: { changes: 1 } });
  });

  it("says when an assignment still covers the store (all, or its region), and not for another region", async () => {
    const { id: companyId } = await makeCompany("stop-assigned");
    const north = await makeRegion(companyId, "North");
    const south = await makeRegion(companyId, "South");
    const s = await companyStoreWithPlanogram(companyId, north, "stop-assigned");
    const assign = (productId: string, groupKind: string, groupId: string | null) =>
      db.insert(catalogAssignments).values({ catalogId: s.catalogId, productId, groupKind, groupId });
    await assign(s.f.productId, "region", south);
    expect((await stopCarryingReach(s.store, s.f.productId)).assignedBy).toBeNull();
    await assign(s.f.productId, "region", north);
    expect((await stopCarryingReach(s.store, s.f.productId)).assignedBy).toBe("Test company stop-assigned");
    await assign(s.otherProductId, "all", null);
    expect(await stopCarrying(s.store, s.otherProductId)).toMatchObject({ status: "stopped", assignedBy: "Test company stop-assigned" });
    // Moving the store out of North ends the region cover.
    await db.update(storeProfiles).set({ regionId: south }).where(eq(storeProfiles.storeId, s.store));
    await db.delete(catalogAssignments).where(eq(catalogAssignments.groupKind, "all"));
    await db.update(storeProfiles).set({ regionId: null }).where(eq(storeProfiles.storeId, s.store));
    expect((await stopCarryingReach(s.store, s.f.productId)).assignedBy).toBeNull();
  });

  it("is for company stores: a standalone store deletes instead", async () => {
    const store = await makeStore("stop-solo");
    const f = await seedStoreFixtures(store);
    expect(await stopCarrying(store, f.productId)).toEqual({ status: "standalone" });
    expect(await carriedBy(store, f.productId)).toBe(true);
  });
});

describe("a company store's definitions", () => {
  it("are refused through the store writes, with the company's name", async () => {
    const { id: companyId } = await makeCompany("def-refused");
    const s = await companyStoreWithPlanogram(companyId, null, "def-refused");
    const input = {
      name: "X", styleNumber: "X-1", brand: null, categoryId: s.f.categoryId, color: "Black", sizeRange: null, swatch: null, texture: null,
      status: "in_stock" as const, overrides: {},
    };
    expect(await createProduct(s.store, input as never)).toEqual({ status: "set-by-company", company: "Test company def-refused" });
    expect(await db.select().from(products).where(eq(products.styleNumber, "X-1"))).toEqual([]);
  });

  it("cannot have its price changed through the store, and the company's price stays", async () => {
    const { id: companyId } = await makeCompany("def-price");
    const s = await companyStoreWithPlanogram(companyId, null, "def-price");
    await db.update(products).set({ priceCents: 500 }).where(eq(products.id, s.f.productId));
    const [row] = await db.select({ version: products.version }).from(products).where(eq(products.id, s.f.productId));
    const input = {
      name: "Priced", styleNumber: "P-1", brand: null, categoryId: s.f.categoryId, color: "Black", sizeRange: null, swatch: null, texture: null,
      status: "in_stock" as const, overrides: {}, priceCents: 9999,
    };
    expect(await updateProduct(s.store, s.f.productId, row.version, input as never)).toEqual({ status: "set-by-company", company: "Test company def-price" });
    const [after] = await db.select({ priceCents: products.priceCents }).from(products).where(eq(products.id, s.f.productId));
    expect(after.priceCents).toBe(500);
  });
});
