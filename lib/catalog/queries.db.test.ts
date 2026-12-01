// 0.7.3 C7: what /company/catalog reads. "Carried in N of M stores" is one grouped count from store_products; a
// regional manager's counts are out of their region's stores only; another company's products are never in the list.

import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { searchInput } from "@/lib/products/schemas";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { carriedCounts, catalogFacets, catalogProductImagePath, searchCatalog, searchCatalogIds } from "./queries";

const madeStores: string[] = [];

afterAll(async () => {
  if (madeStores.length) await db.delete(organization).where(inArray(organization.id, madeStores));
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** Company with regions A and B; stores 1 and 2 in A, store 3 in B. The catalog has three products. */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const a = await makeRegion(company.id, "Region A");
  const b = await makeRegion(company.id, "Region B");
  const s1 = (await makeCompanyStore(company.id, a, `${label}-1`)).store;
  const s2 = (await makeCompanyStore(company.id, a, `${label}-2`)).store;
  const s3 = (await makeCompanyStore(company.id, b, `${label}-3`)).store;
  const f = await seedStoreFixtures(s1, `Pant ${label}`);
  const catalogId = await catalogOf(s1);
  const add = async (name: string, brand: string | null = null) => {
    const [row] = await db.insert(products).values({ catalogId, name, brand, categoryId: f.categoryId, color: "Black", imagePath: `catalogs/${catalogId}/products/${name}.webp` }).returning({ id: products.id });
    return row.id;
  };
  const carry = (store: string, productId: string) => db.insert(storeProducts).values({ storeId: store, catalogId, productId }).onConflictDoNothing();
  return { company, a, b, s1, s2, s3, f, catalogId, add, carry };
}

const input = (change: Record<string, unknown> = {}) => searchInput.parse(change);

describe("carriedCounts and searchCatalog", { timeout: 60_000 }, () => {
  it("counts the stores that carry each product, out of all the company's stores", async () => {
    const t = await setup("q-count");
    const tee = await t.add("Tee");
    const jean = await t.add("Jean");
    const none = await t.add("Cap");
    await t.carry(t.s1, tee);
    await t.carry(t.s2, tee);
    await t.carry(t.s3, tee);
    await t.carry(t.s1, jean);
    // s1 carries its own seeded product too: counted for that product only.
    const { counts, storeCount } = await carriedCounts(t.catalogId, [tee, jean, none], null);
    expect(storeCount).toBe(3);
    expect(counts.get(tee)).toBe(3);
    expect(counts.get(jean)).toBe(1);
    expect(counts.get(none) ?? 0).toBe(0);

    const page = await searchCatalog(t.catalogId, input({ q: "tee" }), null);
    expect(page.storeCount).toBe(3);
    expect(page.results.map((r) => [r.name, r.carriedIn])).toEqual([["Tee", 3]]);
  });

  it("a regional manager's counts are out of their region's stores only", async () => {
    const t = await setup("q-region");
    const tee = await t.add("Tee");
    await t.carry(t.s1, tee);
    await t.carry(t.s3, tee);
    const inA = await searchCatalog(t.catalogId, input({ q: "tee" }), t.a);
    expect(inA.storeCount).toBe(2);
    expect(inA.results[0].carriedIn).toBe(1);
    const inB = await searchCatalog(t.catalogId, input({ q: "tee" }), t.b);
    expect(inB.storeCount).toBe(1);
    expect(inB.results[0].carriedIn).toBe(1);
    // A region id that matches nothing (a regional manager with no region) reads as no stores, never the company's.
    const nowhere = await searchCatalog(t.catalogId, input({ q: "tee" }), "");
    expect(nowhere.storeCount).toBe(0);
    expect(nowhere.results[0].carriedIn).toBe(0);
  });

  it("filters by brand and lists the whole catalog, never another company's", async () => {
    const t = await setup("q-filter");
    const other = await setup("q-filter-2");
    await t.add("Nike Tee", "Nike");
    await t.add("Adidas Tee", "Adidas");
    await other.add("Their Tee", "Nike");
    const nike = await searchCatalog(t.catalogId, input({ brands: ["nike"] }), null);
    expect(nike.results.map((r) => r.name)).toEqual(["Nike Tee"]);
    const all = await searchCatalog(t.catalogId, input(), null);
    expect(all.results.map((r) => r.name)).not.toContain("Their Tee");
    expect(all.total).toBe(3);
    const facets = await catalogFacets(t.catalogId);
    expect(facets.brands).toEqual(["Adidas", "Nike"]);
    expect(await searchCatalogIds(t.catalogId, input(), 2)).toHaveLength(2);
  });

  it("reads a product's image path only from its own catalog", async () => {
    const t = await setup("q-image");
    const other = await setup("q-image-2");
    const mine = await t.add("Mine");
    expect(await catalogProductImagePath(t.catalogId, mine)).toBe(`catalogs/${t.catalogId}/products/Mine.webp`);
    expect(await catalogProductImagePath(other.catalogId, mine)).toBeNull();
  });
});
