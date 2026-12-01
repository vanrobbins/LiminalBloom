// 0.7.3 C11: a place made while a delete runs trips the restrict key (Postgres 23001). Each path says so in its own
// words (placed / conflict / refused) instead of failing generically, and is redone once where redoing is right.

import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { productCategories, productLocations, products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import { stopCarrying } from "@/lib/products/carry";
import { dropStores } from "@/lib/products/test-stores";

import { assignProduct, unassignProduct } from "./assign";
import { deleteCatalogCategory, deleteCatalogProduct, forceDeleteCatalogProduct } from "./delete";
import { companyStoreWithPlanogram } from "./test-catalog";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});
afterEach(() => vi.restoreAllMocks());

const restrict = () => Object.assign(new Error('update or delete on table "store_products" violates RESTRICT setting of foreign key constraint'), { code: "23001" });
/** The next batch runs `before` first: a store placing the product between the person's check and the delete. */
function raceOnce(before: () => Promise<unknown>) {
  const real = db.batch.bind(db) as (q: unknown) => Promise<unknown>;
  vi.spyOn(db, "batch").mockImplementationOnce((async (q: unknown) => {
    await before();
    return real(q);
  }) as never);
}
const place = (store: string, faceId: string, productId: string) =>
  db.insert(productLocations).values({ storeId: store, productId, presentation: "folded", faceId, col: 4, row: 0, colSpan: 1, rowSpan: 1 });
const exists = async (id: string) => (await db.select({ id: products.id }).from(products).where(eq(products.id, id))).length === 1;

describe("a place made while a delete runs", () => {
  it("plain delete answers placed, not a failure", async () => {
    const { id: companyId } = await makeCompany("rr-plain");
    const s = await companyStoreWithPlanogram(companyId, null, "rr-plain");
    raceOnce(() => place(s.store, s.f.faceId, s.otherProductId));
    const out = await deleteCatalogProduct(s.catalogId, s.otherProductId, 1);
    expect(out).toEqual({ status: "placed", stores: 1, message: "Placed in 1 store. Stores must stop carrying it first, or use Force delete." });
    expect(await exists(s.otherProductId)).toBe(true);
  });

  it("category delete answers placed, not a failure", async () => {
    const { id: companyId } = await makeCompany("rr-cat");
    const s = await companyStoreWithPlanogram(companyId, null, "rr-cat");
    const [category] = await db.insert(productCategories).values({ catalogId: s.catalogId, name: "Race" }).returning({ id: productCategories.id });
    const [product] = await db.insert(products).values({ catalogId: s.catalogId, name: "Race tee", categoryId: category.id, color: "Red" }).returning({ id: products.id });
    await db.insert(storeProducts).values({ storeId: s.store, catalogId: s.catalogId, productId: product.id });
    raceOnce(() => place(s.store, s.f.faceId, product.id));
    const out = await deleteCatalogCategory(s.catalogId, category.id, 1, 1);
    expect(out).toMatchObject({ status: "placed", stores: 1 });
    expect(await exists(product.id)).toBe(true);
  });

  it("force delete redoes the batch once, then calls it a conflict", async () => {
    const { id: companyId, ownerId } = await makeCompany("rr-force");
    const s = await companyStoreWithPlanogram(companyId, null, "rr-force");
    const scope = { companyId, catalogId: s.catalogId, actor: { userId: ownerId, name: "Ana" } };
    const name = (await db.select({ n: products.name }).from(products).where(eq(products.id, s.otherProductId)))[0].n;
    vi.spyOn(db, "batch").mockRejectedValueOnce(restrict());
    expect(await forceDeleteCatalogProduct(scope, s.otherProductId, 1, name)).toMatchObject({ status: "saved" });
    expect(await exists(s.otherProductId)).toBe(false);

    const name2 = (await db.select({ n: products.name }).from(products).where(eq(products.id, s.f.productId)))[0].n;
    vi.spyOn(db, "batch").mockRejectedValue(restrict());
    expect(await forceDeleteCatalogProduct(scope, s.f.productId, 1, name2)).toEqual({ status: "conflict" });
    vi.restoreAllMocks();
    expect(await exists(s.f.productId)).toBe(true);
  });

  it("stop carrying redoes the batch once, then calls it a conflict and keeps the carried row", async () => {
    const { id: companyId } = await makeCompany("rr-stop");
    const s = await companyStoreWithPlanogram(companyId, null, "rr-stop");
    vi.spyOn(db, "batch").mockRejectedValueOnce(restrict());
    expect(await stopCarrying(s.store, s.otherProductId)).toMatchObject({ status: "stopped" });

    vi.spyOn(db, "batch").mockRejectedValue(restrict());
    expect(await stopCarrying(s.store, s.f.productId)).toEqual({ status: "conflict" });
    vi.restoreAllMocks();
    expect((await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, s.store), eq(storeProducts.productId, s.f.productId)))).length).toBe(1);
  });

  it("un-assign redoes the batch once, then refuses in words", async () => {
    const { id: companyId, ownerId } = await makeCompany("rr-unassign");
    const s = await companyStoreWithPlanogram(companyId, null, "rr-unassign");
    const actor = { userId: ownerId, companyId, scope: "all" as const };
    await assignProduct(s.catalogId, actor, [s.otherProductId], { kind: "all" });
    vi.spyOn(db, "batch").mockRejectedValueOnce(restrict());
    expect(await unassignProduct(s.catalogId, actor, s.otherProductId, { kind: "all" })).toMatchObject({ status: "unassigned" });

    vi.spyOn(db, "batch").mockRejectedValue(restrict());
    expect(await unassignProduct(s.catalogId, actor, s.f.productId, { kind: "all" })).toEqual({ status: "refused", message: "A store placed it while this ran, so nothing changed. Try again." });
  });
});
