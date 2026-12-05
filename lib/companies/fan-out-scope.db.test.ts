// 0.8.4c A3: climate, move and volume group writes through another company's store id change nothing, and their
// fan-out does not re-add products to the foreign store (a product it stopped carrying stays stopped).

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { products, storeProducts, volumeGroups } from "@/db/schema";
import { assignProduct } from "@/lib/catalog/assign";
import { dropPeople } from "@/lib/access/test-roles";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { setStoreClimate } from "./climate-write";
import { moveStore } from "./structure-write";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "./test-companies";
import { setStoreVolumeGroup } from "./volume-groups-write";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

describe("fan-out stays inside the caller's company", { timeout: 60_000 }, () => {
  it("leaves a foreign store's stopped product stopped after climate, move and volume writes", async () => {
    const ownerA = await makeBareAccount("fo-a-owner");
    const a = await makeCompany("fo-a", ownerA);
    const ownerB = await makeBareAccount("fo-b-owner");
    const b = await makeCompany("fo-b", ownerB);
    const theirs = await makeCompanyStore(b.id, null, "fo-theirs");
    const regionA = await makeRegion(a.id, "Mine");
    const [groupA] = await db.insert(volumeGroups).values({ companyId: a.id, name: "Mine" }).returning({ id: volumeGroups.id });
    const f = await seedStoreFixtures(theirs.store);
    const catalogId = await catalogOf(theirs.store);
    const [p] = await db.insert(products).values({ catalogId, name: "Fo", styleNumber: `T-${randomUUID().slice(0, 8)}`, categoryId: f.categoryId, color: "Black" }).returning({ id: products.id });
    await assignProduct(catalogId, { userId: ownerB, companyId: b.id, scope: "all" }, [p.id], { kind: "all" });
    // Their store chose to stop carrying it.
    await db.delete(storeProducts).where(eq(storeProducts.productId, p.id));
    const carriers = async () => (await db.select({ s: storeProducts.storeId }).from(storeProducts).where(eq(storeProducts.productId, p.id))).length;
    expect(await carriers()).toBe(0);

    const actor = { userId: ownerA, name: "Ana" };
    expect(await setStoreClimate(a.id, actor, theirs.store, "hot")).toEqual({ status: "gone" });
    expect(await moveStore(a.id, actor, theirs.store, regionA)).toEqual({ status: "gone" });
    expect(await setStoreVolumeGroup(a.id, actor, theirs.store, groupA.id)).toEqual({ status: "gone" });
    expect(await carriers()).toBe(0);
  });
});
