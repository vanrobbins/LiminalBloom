// Setup for the 0.7.3 catalog DB tests: company stores that read the company's catalog, with products,
// planograms and places written as the owner (setting up is not what the tests check).

import { randomUUID } from "node:crypto";

import { db } from "@/db";
import { fixtureFaces, fixtures, planogramAdjustmentChanges, planogramPlacements, productLocations, storeProducts } from "@/db/schema";
import { makeCompanyStore } from "@/lib/companies/test-companies";
import { addAdjustment, change } from "@/lib/planograms/test-adjustments";
import { addProduct, rawPlanogram } from "@/lib/planograms/test-planograms";
import { catalogOf, seedStoreFixtures, type StoreFixtures } from "@/lib/products/test-stores";

export type CompanyStoreSetup = {
  store: string;
  f: StoreFixtures;
  planogramId: string;
  otherProductId: string;
  catalogId: string;
};

/** A company store with a table, a planogram, and two products it carries (the first with a location on the table). */
export async function companyStoreWithPlanogram(companyId: string, regionId: string | null, label: string): Promise<CompanyStoreSetup> {
  const store = (await makeCompanyStore(companyId, regionId, label)).store;
  const f = await seedStoreFixtures(store, `Pant ${label}`);
  const planogramId = await rawPlanogram(store, f.fixtureId);
  const otherProductId = await addProduct(store, f.categoryId, `Jean ${label}`);
  return { store, f, planogramId, otherProductId, catalogId: await catalogOf(store) };
}

/** A second store of the same company that carries the product, with its own table, location and planogram placement of it. */
export async function carryAndPlace(companyId: string, productId: string, label: string) {
  const store = (await makeCompanyStore(companyId, null, label)).store;
  const catalogId = await catalogOf(store);
  await db.insert(storeProducts).values({ storeId: store, catalogId, productId });
  // Its own table (the catalog's category and products already exist, so no seedStoreFixtures here).
  const f = { fixtureId: randomUUID(), faceId: randomUUID() };
  await db.insert(fixtures).values({ id: f.fixtureId, storeId: store, type: "table", name: "Front table 1", x: 100, y: 100, width: 72, depth: 36 });
  await db.insert(fixtureFaces).values({ id: f.faceId, storeId: store, fixtureId: f.fixtureId, side: "top", columns: 6, rows: 3 });
  const planogramId = await rawPlanogram(store, f.fixtureId);
  await db.insert(productLocations).values({ storeId: store, productId, presentation: "folded", faceId: f.faceId, col: 3, row: 0, colSpan: 1, rowSpan: 1 });
  await db.insert(planogramPlacements).values({
    id: randomUUID(), storeId: store, planogramId, faceId: f.faceId, productId, presentation: "folded", col: 4, row: 0, colSpan: 1, rowSpan: 1,
  });
  return { store, planogramId, f };
}

/** A placement of the store's first product (besides its location) and an adjustment change that replaces it. */
export async function placeEverywhere(s: CompanyStoreSetup): Promise<void> {
  await db.insert(planogramPlacements).values({
    id: randomUUID(), storeId: s.store, planogramId: s.planogramId, faceId: s.f.faceId, productId: s.f.productId,
    presentation: "folded", col: 3, row: 0, colSpan: 2, rowSpan: 2,
  });
  const adjustmentId = await addAdjustment(s);
  await db.insert(planogramAdjustmentChanges).values(change(s, adjustmentId));
}
