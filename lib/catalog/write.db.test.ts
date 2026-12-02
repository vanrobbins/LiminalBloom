// 0.7.3 C4: a company's catalog writes go through withCatalog (spec §2.5, §3): no carried row is made, and
// the catalog's role cannot reach store_products.

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productFootprints, products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import { withCatalog } from "@/lib/db/with-catalog";
import { productInput } from "@/lib/products/schemas";
import { dropStores } from "@/lib/products/test-stores";

import { createCatalogCategory, createCatalogProduct, updateCatalogCategory, updateCatalogProduct } from "./write";
import { companyStoreWithPlanogram } from "./test-catalog";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const category = { name: "Tops", sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2, sizeRange: "Regular" };

const none = { side_hung: null, face_out: null, folded: null };
const form = (categoryId: string, over: Record<string, unknown> = {}, overrides: Record<string, unknown> = {}) =>
  productInput.parse({
    name: "Boxy Tee", styleNumber: "BT-1", brand: "", categoryId, color: "White", sizeRange: null, status: "in_stock",
    overrides: { ...none, ...overrides }, ...over,
  });

describe("company catalog writes", () => {
  it("creates and edits a category and a product without making any carried row", async () => {
    const { id: companyId } = await makeCompany("cw-create");
    const s = await companyStoreWithPlanogram(companyId, null, "cw-create");
    const before = (await db.select().from(storeProducts).where(eq(storeProducts.catalogId, s.catalogId))).length;

    const cat = await createCatalogCategory(s.catalogId, category);
    expect(cat.status).toBe("saved");
    const categoryId = (cat as { id: string }).id;
    expect(await createCatalogCategory(s.catalogId, category)).toEqual({ status: "duplicate", field: "name" });

    const made = await createCatalogProduct(s.catalogId, form(categoryId, {}, { folded: { columns: 6, rows: 3 } }));
    expect(made.status).toBe("saved");
    const id = (made as { id: string }).id;
    expect((await db.select().from(productFootprints).where(eq(productFootprints.productId, id))).length).toBe(1);
    expect((await db.select().from(storeProducts).where(eq(storeProducts.catalogId, s.catalogId))).length).toBe(before);
    expect(await createCatalogProduct(s.catalogId, form(categoryId))).toEqual({ status: "duplicate", field: "styleNumber" });

    expect(await updateCatalogProduct(s.catalogId, id, 1, form(categoryId, { name: "Boxy Tee 2" }))).toEqual({ status: "saved" });
    const [row] = await db.select().from(products).where(eq(products.id, id));
    expect(row).toMatchObject({ name: "Boxy Tee 2", version: 2 });
    expect((await db.select().from(productFootprints).where(eq(productFootprints.productId, id))).length).toBe(0);
    expect(await updateCatalogProduct(s.catalogId, id, 1, form(categoryId))).toEqual({ status: "conflict" });

    expect(await updateCatalogCategory(s.catalogId, categoryId, 1, { ...category, name: "Tees" })).toEqual({ status: "saved" });
    expect(await updateCatalogCategory(s.catalogId, categoryId, 1, category)).toEqual({ status: "conflict" });
    const [renamed] = await db.select().from(productCategories).where(eq(productCategories.id, categoryId));
    expect(renamed.name).toBe("Tees");
  });

  it("writes a product's price through the company path, on create and edit", async () => {
    const { id: companyId } = await makeCompany("cw-price");
    const s = await companyStoreWithPlanogram(companyId, null, "cw-price");
    const made = await createCatalogProduct(s.catalogId, form(s.f.categoryId, { styleNumber: "PR-1", price: "$1,299.50" }));
    expect(made.status).toBe("saved");
    const id = (made as { id: string }).id;
    expect((await db.select().from(products).where(eq(products.id, id)))[0].priceCents).toBe(129950);
    expect(await updateCatalogProduct(s.catalogId, id, 1, form(s.f.categoryId, { styleNumber: "PR-1", price: "" }))).toEqual({ status: "saved" });
    expect((await db.select().from(products).where(eq(products.id, id)))[0].priceCents).toBeNull();
  });

  it("cannot reach another catalog's rows, and withCatalog cannot touch store_products", async () => {
    const { id: companyId } = await makeCompany("cw-scope");
    const s = await companyStoreWithPlanogram(companyId, null, "cw-scope");
    const { id: otherCompany } = await makeCompany("cw-scope-other");
    const other = await companyStoreWithPlanogram(otherCompany, null, "cw-scope-other");

    // A product id from another company is a conflict (no row matched), not a write.
    expect(await updateCatalogProduct(s.catalogId, other.f.productId, 1, form(s.f.categoryId))).toEqual({ status: "conflict" });
    const [untouched] = await db.select().from(products).where(eq(products.id, other.f.productId));
    expect(untouched.version).toBe(1);

    const carried = and(eq(storeProducts.storeId, s.store), eq(storeProducts.productId, s.f.productId));
    expect(await withCatalog(s.catalogId, [db.select().from(storeProducts)] as const).then(([rows]) => rows)).toEqual([]);
    await withCatalog(s.catalogId, [db.update(storeProducts).set({ status: "sold_out" }).where(carried)]);
    await withCatalog(s.catalogId, [db.delete(storeProducts).where(carried)]);
    const [row] = await db.select().from(storeProducts).where(carried);
    expect(row).toMatchObject({ status: "in_stock", version: 1 });
    await expect(
      withCatalog(s.catalogId, [db.insert(storeProducts).values({ storeId: s.store, catalogId: s.catalogId, productId: s.otherProductId })]),
    ).rejects.toThrow();
  });
});
