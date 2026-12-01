// 0.7.3 C6: the Whole catalog list, the brand filter and the store's own image in reads.

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { companyStoreWithPlanogram } from "@/lib/catalog/test-catalog";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";

import { listBrands, listCategories, listColors, productImagePath, search } from "./queries";
import { searchInput } from "./schemas";
import { dropStores } from "./test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

async function storeWithALooseProduct(label: string) {
  const { id: companyId } = await makeCompany(label);
  const s = await companyStoreWithPlanogram(companyId, null, label);
  await db.update(products).set({ brand: "Acme Co" }).where(eq(products.id, s.f.productId));
  const [loose] = await db
    .insert(products)
    .values({ catalogId: s.catalogId, name: `Loose ${label}`, styleNumber: `L-${randomUUID().slice(0, 6)}`, brand: "Other Co", categoryId: s.f.categoryId, color: "Green" })
    .returning({ id: products.id });
  return { ...s, looseId: loose.id };
}

describe("Whole catalog", () => {
  it("lists only carried products by default, and every catalog product with wholeCatalog", async () => {
    const s = await storeWithALooseProduct("c6-whole");
    const carried = await search(s.store, searchInput.parse({}));
    expect(carried.results.map((r) => r.id)).not.toContain(s.looseId);
    expect(carried.results.every((r) => r.carried !== false)).toBe(true);

    const whole = await search(s.store, searchInput.parse({ wholeCatalog: true }));
    const loose = whole.results.find((r) => r.id === s.looseId);
    expect(loose).toMatchObject({ carried: false, status: "in_stock", locations: [] });
    expect(whole.results.find((r) => r.id === s.f.productId)?.carried).toBe(true);
    expect(whole.total).toBe(carried.total + 1);
  });

  it("filters by brand, in either view", async () => {
    const s = await storeWithALooseProduct("c6-brand");
    const whole = await search(s.store, searchInput.parse({ wholeCatalog: true, brands: ["other co"] }));
    expect(whole.results.map((r) => r.id)).toEqual([s.looseId]);
    const carried = await search(s.store, searchInput.parse({ brands: ["Other Co"] }));
    expect(carried.results).toEqual([]);
  });

  it("lists the brands and colors of what is listed", async () => {
    const s = await storeWithALooseProduct("c6-facets");
    expect(await listBrands(s.store)).toEqual(["Acme Co"]);
    expect(await listBrands(s.store, true)).toEqual(["Acme Co", "Other Co"]);
    expect(await listColors(s.store, true)).toContain("Green");
    expect(await listColors(s.store)).not.toContain("Green");
  });

  it("counts a category's whole catalog for a company delete", async () => {
    const s = await storeWithALooseProduct("c6-count");
    const count = async (whole: boolean) => (await listCategories(s.store, whole)).find((c) => c.id === s.f.categoryId)?.productCount;
    expect(await count(false)).toBe(2);
    expect(await count(true)).toBe(3);
  });
});

describe("the store's own image in reads", () => {
  it("prefers the override in lists and the image route's lookup, and serves a product the store does not carry", async () => {
    const s = await storeWithALooseProduct("c6-override");
    await db.update(products).set({ imagePath: "catalogs/x/products/company.png" }).where(eq(products.id, s.f.productId));
    expect(await productImagePath(s.store, s.f.productId)).toBe("catalogs/x/products/company.png");
    await db
      .update(storeProducts)
      .set({ imageOverride: `stores/${s.store}/overrides/${s.f.productId}-abcd1234.png` })
      .where(and(eq(storeProducts.storeId, s.store), eq(storeProducts.productId, s.f.productId)));
    expect(await productImagePath(s.store, s.f.productId)).toBe(`stores/${s.store}/overrides/${s.f.productId}-abcd1234.png`);
    const row = (await search(s.store, searchInput.parse({}))).results.find((r) => r.id === s.f.productId);
    expect(row).toMatchObject({ imageKey: `${s.f.productId}-abcd1234.png`, imageIsOwn: true });

    await db.update(products).set({ imagePath: "catalogs/x/products/loose.png" }).where(eq(products.id, s.looseId));
    expect(await productImagePath(s.store, s.looseId)).toBe("catalogs/x/products/loose.png");
  });
});
