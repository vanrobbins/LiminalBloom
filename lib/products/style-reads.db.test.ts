// 0.7.4 V2: one card per style, its dots, search through colorways, sizes and the style, and the product reads (spec §12.3, §12.6).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productSizes, products, productStyles, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { searchCatalog, searchCatalogIds } from "@/lib/catalog/queries";
import { dropCompanies } from "@/lib/companies/test-companies";

import { productDetail, search, searchProducts } from "./queries";
import { searchInput } from "./schemas";
import { catalogOf, dropStores, makeStore } from "./test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** Linen pant (style 4471): Navy (first, uncarried), Sand and Black carried; Navy has size 30, Black size 32. A loose Tee with no style. */
async function linen(label: string) {
  const store = await makeStore(label);
  const catalogId = await catalogOf(store);
  const [{ id: categoryId }] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const [{ id: styleId }] = await db.insert(productStyles).values({ catalogId, name: "Linen pant", styleNumber: "4471" }).returning({ id: productStyles.id });
  const make = async (name: string, color: string, colorwayPosition: number | null, withStyle = true) =>
    (await db.insert(products).values({ catalogId, categoryId, name, color, styleId: withStyle ? styleId : null, colorwayPosition }).returning({ id: products.id }))[0].id;
  const navy = await make("Linen pant", "Navy", 0);
  const sand = await make("Linen pant", "Sand", 1);
  const black = await make("Linen pant", "Black", 2);
  const tee = await make("Plain tee", "Green", null, false);
  await db.insert(storeProducts).values([sand, black, tee].map((productId) => ({ storeId: store, catalogId, productId })));
  await db.insert(productSizes).values([
    { catalogId, productId: navy, label: "30", sku: `NVY-30-${label}`, position: 0 },
    { catalogId, productId: black, label: "32", sku: `BLK-32-${label}`, position: 0 },
  ]);
  return { store, catalogId, navy, sand, black, tee, label };
}

describe("one row per style", () => {
  it("opens on the first colorway the store carries, with the carried ones as dots", async () => {
    const s = await linen("v2-card");
    const { results, total } = await search(s.store, searchInput.parse({}));
    expect(total).toBe(2);
    const row = results.find((r) => r.id === s.sand);
    expect(row?.colorways?.map((c) => [c.id, c.carried])).toEqual([[s.sand, true], [s.black, true]]);
    expect(results.some((r) => r.id === s.black || r.id === s.navy)).toBe(false);
  });

  it("shows the uncarried colorway hollow in the Whole catalog, not as carried in the store view", async () => {
    const s = await linen("v2-whole");
    const store = (await search(s.store, searchInput.parse({}))).results.find((r) => r.id === s.sand);
    expect(store?.colorways?.some((c) => c.id === s.navy)).toBe(false);
    const whole = (await search(s.store, searchInput.parse({ wholeCatalog: true }))).results.find((r) => r.id === s.sand);
    expect(whole?.colorways?.map((c) => [c.color, c.carried])).toEqual([["Navy", false], ["Sand", true], ["Black", true]]);
    // Each dot carries what the card shows, so it can switch without a refetch.
    expect(whole?.colorways?.[2]).toMatchObject({ id: s.black, status: "in_stock", imageKey: null, swatch: null, locations: [], sizes: [{ label: "32" }] });
  });

  it("reads a style of one, and a product with no style, exactly as before", async () => {
    const s = await linen("v2-one");
    const tee = (await search(s.store, searchInput.parse({}))).results.find((r) => r.id === s.tee);
    expect(tee).toBeDefined();
    expect(tee).not.toHaveProperty("colorways");
    expect(tee).not.toHaveProperty("matchedProductId");
    expect(tee).not.toHaveProperty("sizes");
    // A style the store carries one colorway of is a style of one in the store view.
    await db.delete(storeProducts).where(eq(storeProducts.productId, s.black));
    const one = (await search(s.store, searchInput.parse({}))).results.find((r) => r.id === s.sand);
    expect(one).not.toHaveProperty("colorways");
  });

  it("lists every colorway as its own row for the palette and the picker", async () => {
    const s = await linen("v2-flat");
    const flat = await search(s.store, searchInput.parse({}), 30, false);
    expect(flat.results.map((r) => r.id).sort()).toEqual([s.sand, s.black, s.tee].sort());
    expect(flat.results.every((r) => !("colorways" in r))).toBe(true);
    expect((await searchProducts(s.store, searchInput.parse({}))).length).toBe(3);
  });
});

describe("search through colorways, sizes and the style", () => {
  it("opens on the colorway whose colour matched", async () => {
    const s = await linen("v2-colour");
    const { results } = await search(s.store, searchInput.parse({ q: "black linen" }));
    expect(results[0]).toMatchObject({ id: s.black, matchedProductId: s.black });
    expect(results[0].colorways?.length).toBe(2);
  });

  it("opens on the colorway with the size SKU or label", async () => {
    const s = await linen("v2-sku");
    const bySku = await search(s.store, searchInput.parse({ q: `blk-32-${s.label}` }));
    expect(bySku.total).toBe(1);
    expect(bySku.results[0]).toMatchObject({ id: s.black, matchedProductId: s.black });
    // Navy's size belongs to an uncarried colorway: nothing in the store view, the match in the Whole catalog.
    expect((await search(s.store, searchInput.parse({ q: `nvy-30-${s.label}` }))).total).toBe(0);
    const whole = await search(s.store, searchInput.parse({ q: `nvy-30-${s.label}`, wholeCatalog: true }));
    expect(whole.results[0]).toMatchObject({ id: s.navy, carried: false, matchedProductId: s.navy });
    const byLabel = await search(s.store, searchInput.parse({ q: "32" }));
    expect(byLabel.results.map((r) => r.id)).toEqual([s.black]);
  });

  it("matches the style number and name, one row for the style", async () => {
    const s = await linen("v2-style");
    const byNumber = await search(s.store, searchInput.parse({ q: "4471" }));
    expect(byNumber.total).toBe(1);
    expect(byNumber.results[0].id).toBe(s.sand);
  });
});

describe("product and catalog reads", () => {
  it("carries the colorway's sizes and its sibling colorways", async () => {
    const s = await linen("v2-detail");
    const detail = await productDetail(s.store, s.black);
    expect(detail?.sizes).toMatchObject([{ label: "32", position: 0 }]);
    expect(detail?.colorways?.map((c) => c.id)).toEqual([s.sand, s.black]);
    const tee = await productDetail(s.store, s.tee);
    expect(tee).not.toHaveProperty("colorways");
    expect(tee).not.toHaveProperty("sizes");
  });

  it("the company catalog groups by style with a carried count per colorway, and the bulk ids stay per product", async () => {
    const s = await linen("v2-company");
    const page = await searchCatalog(s.catalogId, searchInput.parse({}), null);
    expect(page.total).toBe(2);
    const row = page.results.find((r) => r.id === s.navy);
    expect(row?.colorways?.map((c) => [c.color, c.carriedIn])).toEqual([["Navy", 0], ["Sand", 1], ["Black", 1]]);
    expect(page.results.find((r) => r.id === s.tee)).not.toHaveProperty("colorways");
    expect((await searchCatalogIds(s.catalogId, searchInput.parse({}), 50)).length).toBe(4);
  });
});
