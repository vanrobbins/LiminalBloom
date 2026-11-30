// 0.7.3 C5: from a company store, a company.catalog holder of that company edits the definition through
// withCatalog; a store-only products.edit holder is refused with "Set by {company}." (spec 3).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { products } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import { companyStoreWithPlanogram } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import * as currentMember from "@/lib/current-member";
import { dropStores } from "@/lib/products/test-stores";

import { saveProduct } from "./actions";
import { saveCategory } from "./categories/actions";

vi.mock("@/lib/current-member");

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const none = { side_hung: null, face_out: null, folded: null };
const body = (categoryId: string, name: string) => ({ name, styleNumber: "CP-1", categoryId, color: "Blue", sizeRange: null, status: "in_stock", overrides: none });

function asMember(store: string, companyId: string, companySwitches: ("company.catalog" | "company.assign")[]) {
  const member = { ...memberWith(store, EVERYTHING.switches), company: { id: companyId, name: "Test company", role: "corporate_admin" as const, regionId: null, regionName: null, switches: companySwitches } };
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => member));
}

describe("a company store's definitions from the store screens", () => {
  it("a company.catalog holder of the store's company edits the product and the category", async () => {
    const { id: companyId } = await makeCompany("c5-edit");
    const s = await companyStoreWithPlanogram(companyId, null, "c5-edit");
    asMember(s.store, companyId, ["company.catalog"]);
    const [row] = await db.select().from(products).where(eq(products.id, s.f.productId));

    const saved = await saveProduct(s.f.productId, row.version, body(s.f.categoryId, "Renamed by company"));
    expect(saved).toEqual({ status: "saved", id: s.f.productId });
    expect((await db.select().from(products).where(eq(products.id, s.f.productId)))[0].name).toBe("Renamed by company");

    const created = await saveProduct(null, null, { ...body(s.f.categoryId, "Brand new"), styleNumber: "CP-2" });
    expect(created.status).toBe("saved");

    const cat = { name: "Outerwear", sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2, sizeRange: "Regular" };
    expect(await saveCategory(null, null, cat)).toEqual({ status: "saved" });
  });

  it("a store-only products.edit holder is refused with Set by {company}.", async () => {
    const { id: companyId } = await makeCompany("c5-refused");
    const s = await companyStoreWithPlanogram(companyId, null, "c5-refused");
    asMember(s.store, companyId, []);
    const [row] = await db.select().from(products).where(eq(products.id, s.f.productId));

    const refused = await saveProduct(s.f.productId, row.version, body(s.f.categoryId, "Nope"));
    expect(refused).toEqual({ status: "invalid", errors: { name: "Set by Test company c5-refused." } });
    expect((await db.select().from(products).where(eq(products.id, s.f.productId)))[0].name).toBe(row.name);
  });

  it("company.catalog of another company does not reach this store's catalog", async () => {
    const { id: mine } = await makeCompany("c5-mine");
    const { id: theirs } = await makeCompany("c5-theirs");
    const s = await companyStoreWithPlanogram(theirs, null, "c5-theirs-store");
    asMember(s.store, mine, ["company.catalog"]);
    const result = await saveProduct(null, null, body(s.f.categoryId, "Sneaky"));
    expect(result.status).toBe("invalid");
  });
});
