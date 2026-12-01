// 0.7.3 C11: a store's own image (store_products.image_override) goes when its carried row does, whichever way
// the row goes: a plain delete, a force delete, a category delete, or an un-assign (spec §5). Quietly, after the commit.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { productLocations, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import * as images from "@/lib/products/images";
import { dropStores } from "@/lib/products/test-stores";

import { assignProduct, unassignProduct } from "./assign";
import { deleteCatalogCategory, deleteCatalogProduct, forceDeleteCatalogProduct } from "./delete";
import { companyStoreWithPlanogram } from "./test-catalog";

vi.mock("@/lib/products/images", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/products/images")>()), deleteImagesQuietly: vi.fn(async () => {}) }));

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});
beforeEach(() => vi.clearAllMocks());

const setOverride = (productId: string, path: string) => db.update(storeProducts).set({ imageOverride: path }).where(eq(storeProducts.productId, productId));
const deleted = () => vi.mocked(images.deleteImagesQuietly).mock.calls.flatMap((c) => [...c[0]]);

describe("a store's own image goes with its carried row", () => {
  it("plain delete", async () => {
    const { id: companyId } = await makeCompany("oc-plain");
    const s = await companyStoreWithPlanogram(companyId, null, "oc-plain");
    await setOverride(s.otherProductId, "stores/x/overrides/plain.jpg");
    expect((await deleteCatalogProduct(s.catalogId, s.otherProductId, 1)).status).toBe("saved");
    expect(deleted()).toEqual(["stores/x/overrides/plain.jpg"]);
  });

  it("force delete", async () => {
    const { id: companyId, ownerId } = await makeCompany("oc-force");
    const s = await companyStoreWithPlanogram(companyId, null, "oc-force");
    await setOverride(s.f.productId, "stores/x/overrides/force.jpg");
    const out = await forceDeleteCatalogProduct({ companyId, catalogId: s.catalogId, actor: { userId: ownerId, name: "Ana" } }, s.f.productId, 1, "Pant oc-force");
    expect(out.status).toBe("saved");
    expect(deleted()).toEqual(["stores/x/overrides/force.jpg"]);
  });

  it("category delete", async () => {
    const { id: companyId } = await makeCompany("oc-cat");
    const s = await companyStoreWithPlanogram(companyId, null, "oc-cat");
    await db.delete(productLocations).where(eq(productLocations.storeId, s.store));
    await setOverride(s.otherProductId, "stores/x/overrides/cat.jpg");
    expect((await deleteCatalogCategory(s.catalogId, s.f.categoryId, 1, 2)).status).toBe("saved");
    expect(deleted()).toEqual(["stores/x/overrides/cat.jpg"]);
  });

  it("un-assign, only for the rows it removes", async () => {
    const { id: companyId, ownerId } = await makeCompany("oc-unassign");
    const s = await companyStoreWithPlanogram(companyId, null, "oc-unassign");
    const actor = { userId: ownerId, companyId, scope: "all" as const };
    // The store carries it by its own choice at first; the assignment then makes it the assignment's row.
    await db.delete(storeProducts).where(eq(storeProducts.productId, s.otherProductId));
    await assignProduct(s.catalogId, actor, [s.otherProductId], { kind: "all" });
    await setOverride(s.otherProductId, "stores/x/overrides/assigned.jpg");
    expect(await unassignProduct(s.catalogId, actor, s.otherProductId, { kind: "all" })).toMatchObject({ status: "unassigned", removed: 1 });
    expect(deleted()).toEqual(["stores/x/overrides/assigned.jpg"]);
  });
});
