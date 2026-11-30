// 0.7.3 C6: deleting and force deleting from a company store's screens. The catalog is derived from the
// session's store and the person's company.catalog switch, never from the request.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { companyEvents, productCategories, products } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import { carryAndPlace, companyStoreWithPlanogram } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import * as currentMember from "@/lib/current-member";
import { dropStores } from "@/lib/products/test-stores";

import { removeProduct } from "./actions";
import { forceDeletePreview, forceRemoveProduct } from "./catalog-delete-actions";
import { removeCategory } from "./categories/actions";

vi.mock("@/lib/current-member");

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

function asMember(store: string, companyId: string, companySwitches: ("company.catalog" | "company.assign")[], userId = "member-123") {
  const member = { ...memberWith(store, EVERYTHING.switches, { id: userId, name: "Ana", email: "ana@example.com" }), company: { id: companyId, name: "Test company", role: "corporate_admin" as const, regionId: null, regionName: null, switches: companySwitches } };
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => member));
}

const stillThere = async (id: string) => (await db.select().from(products).where(eq(products.id, id))).length === 1;

/** A company whose first product is placed in two stores; the person works in store one. */
async function placedInTwo(label: string) {
  const { id: companyId, ownerId } = await makeCompany(label);
  const one = await companyStoreWithPlanogram(companyId, null, `${label}-1`);
  await carryAndPlace(companyId, one.f.productId, `${label}-2`);
  return { companyId, ownerId, one };
}

describe("a company store's delete", () => {
  it("is refused for a company.catalog holder while the product is placed, with the refusal text", async () => {
    const t = await placedInTwo("c6-del-placed");
    asMember(t.one.store, t.companyId, ["company.catalog"]);
    expect(await removeProduct(t.one.f.productId, 1)).toEqual({ status: "placed", message: "Placed in 2 stores. Stores must stop carrying it first, or use Force delete." });
    expect(await stillThere(t.one.f.productId)).toBe(true);
  });

  it("deletes an unplaced product for a company.catalog holder, using the catalog derived from the store", async () => {
    const t = await placedInTwo("c6-del-free");
    asMember(t.one.store, t.companyId, ["company.catalog"]);
    expect(await removeProduct(t.one.otherProductId, 1)).toEqual({ status: "saved" });
    expect(await stillThere(t.one.otherProductId)).toBe(false);
  });

  it("is forbidden without company.catalog, and for another company's holder", async () => {
    const t = await placedInTwo("c6-del-no");
    const { id: other } = await makeCompany("c6-del-other");
    asMember(t.one.store, t.companyId, []);
    expect(await removeProduct(t.one.otherProductId, 1)).toEqual({ status: "forbidden" });
    asMember(t.one.store, other, ["company.catalog"]);
    expect(await removeProduct(t.one.otherProductId, 1)).toEqual({ status: "forbidden" });
    expect(await stillThere(t.one.otherProductId)).toBe(true);
  });

  it("refuses a category whose products are placed, for a company.catalog holder", async () => {
    const t = await placedInTwo("c6-cat-placed");
    asMember(t.one.store, t.companyId, ["company.catalog"]);
    const result = await removeCategory(t.one.f.categoryId, 1, 2);
    expect(result.status).toBe("placed");
    expect((await db.select().from(productCategories).where(eq(productCategories.id, t.one.f.categoryId))).length).toBe(1);
  });

  it("refuses a category delete without company.catalog", async () => {
    const t = await placedInTwo("c6-cat-no");
    asMember(t.one.store, t.companyId, []);
    expect(await removeCategory(t.one.f.categoryId, 1, 2)).toEqual({ status: "forbidden" });
  });
});

describe("force delete from a company store", () => {
  it("reads the reach for the confirm, and removes the product everywhere on the typed name", async () => {
    const t = await placedInTwo("c6-force");
    asMember(t.one.store, t.companyId, ["company.catalog"], t.ownerId);
    expect(await forceDeletePreview(t.one.f.productId)).toMatchObject({ status: "ok", stores: 2 });
    const [row] = await db.select().from(products).where(eq(products.id, t.one.f.productId));
    expect(await forceRemoveProduct(t.one.f.productId, row.version, "wrong")).toMatchObject({ status: "name-mismatch" });
    expect(await forceRemoveProduct(t.one.f.productId, row.version, row.name.toUpperCase())).toEqual({ status: "saved" });
    expect(await stillThere(t.one.f.productId)).toBe(false);
    const events = await db.select().from(companyEvents).where(eq(companyEvents.companyId, t.companyId));
    expect(events.map((e) => e.event)).toContain("product_force_deleted");
  });

  it("is forbidden without company.catalog and for another company's holder, whatever id is sent", async () => {
    const t = await placedInTwo("c6-force-no");
    const { id: other } = await makeCompany("c6-force-other");
    const [row] = await db.select().from(products).where(eq(products.id, t.one.f.productId));
    asMember(t.one.store, t.companyId, ["company.assign"]);
    expect(await forceRemoveProduct(t.one.f.productId, row.version, row.name)).toEqual({ status: "forbidden" });
    expect(await forceDeletePreview(t.one.f.productId)).toEqual({ status: "forbidden" });
    asMember(t.one.store, other, ["company.catalog"]);
    expect(await forceRemoveProduct(t.one.f.productId, row.version, row.name)).toEqual({ status: "forbidden" });
    expect(await stillThere(t.one.f.productId)).toBe(true);
  });
});
