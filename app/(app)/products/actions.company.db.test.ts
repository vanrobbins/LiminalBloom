// 0.7.3 C5: from a company store, a company.catalog holder of that company edits the definition through
// withCatalog; a store-only products.edit holder is refused with "Set by {company}." (spec 3).

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import { companyStoreWithPlanogram } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import * as currentMember from "@/lib/current-member";
import { dropStores } from "@/lib/products/test-stores";

import { saveProduct } from "./actions";
import { saveCategory } from "./categories/actions";
import { uploadProductImage } from "./image-actions";

vi.mock("@/lib/current-member");
vi.mock("@/lib/products/images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/products/images")>();
  return { ...actual, putImage: vi.fn(async () => {}), deleteImagesQuietly: vi.fn(async () => {}) };
});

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

describe("a catalog editor's save from a company store carries what they made, and the status is this store's", () => {
  const carriedRow = async (store: string, productId: string) =>
    (await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId))))[0] ?? null;

  it("a product made here is carried here, in the chosen status, and its image upload finds it under the company catalog", async () => {
    const { id: companyId } = await makeCompany("m2-create");
    const s = await companyStoreWithPlanogram(companyId, null, "m2-create");
    asMember(s.store, companyId, ["company.catalog"]);
    const created = await saveProduct(null, null, { ...body(s.f.categoryId, "Wool Coat"), styleNumber: "WC-1", status: "sold_out" });
    expect(created.status).toBe("saved");
    const id = (created as { id: string }).id;
    const row = await carriedRow(s.store, id);
    expect(row).toMatchObject({ carriedBy: "store", status: "sold_out" });
    expect((await db.select().from(products).where(eq(products.id, id)))[0].catalogId).toBe(s.catalogId);
    // The image goes through the catalog, so it needs no carried row either way.
    const form = new FormData();
    form.append("image", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])], "a.jpg", { type: "image/jpeg" }));
    expect((await uploadProductImage(id, form)).status).toBe("saved");
    expect((await db.select().from(products).where(eq(products.id, id)))[0].imagePath).toMatch(new RegExp(`^catalogs/${s.catalogId}/products/${id}-`));
  });

  it("changing Status in the store's edit form is written to this store's carried row", async () => {
    const { id: companyId } = await makeCompany("m6-status");
    const s = await companyStoreWithPlanogram(companyId, null, "m6-status");
    asMember(s.store, companyId, ["company.catalog"]);
    const [row] = await db.select().from(products).where(eq(products.id, s.f.productId));
    const saved = await saveProduct(s.f.productId, row.version, { ...body(s.f.categoryId, row.name), styleNumber: row.styleNumber ?? "", status: "sold_out" });
    expect(saved.status).toBe("saved");
    expect(await carriedRow(s.store, s.f.productId)).toMatchObject({ status: "sold_out", version: 2 });
  });
});
