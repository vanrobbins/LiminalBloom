// Row-level security for shared catalogs (0.7.3 spec §2.5, §8), against the dev database: a store
// reads only its own catalog's products, only its own store_products, and withCatalog cannot reach
// store_products at all. Rows are set up as the owner; what is checked runs as app_store_user.

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { fixtureFaces, fixtures, productCategories, productLocations, products, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { catalogOf, dropStores } from "@/lib/products/test-stores";

import { dbRefusal } from "./test-errors";
import { catalogIdFor, catalogIdForCompany, withCatalog } from "./with-catalog";
import { withStore } from "./with-store";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** Two companies, two stores in X (a, b), one in Y (c), each catalog with one product. */
async function setup(label: string) {
  const x = await makeCompany(`${label}-x`);
  const y = await makeCompany(`${label}-y`);
  const a = (await makeCompanyStore(x.id, null, `${label}-a`)).store;
  const b = (await makeCompanyStore(x.id, null, `${label}-b`)).store;
  const c = (await makeCompanyStore(y.id, null, `${label}-c`)).store;
  const catX = await catalogOf(a);
  const catY = await catalogOf(c);
  const make = async (catalogId: string, name: string) => {
    const [category] = await db.insert(productCategories).values({ catalogId, name: `Cat ${name}` }).returning({ id: productCategories.id });
    const [product] = await db.insert(products).values({ catalogId, categoryId: category.id, name, color: "Black" }).returning({ id: products.id });
    return { product: product.id, category: category.id };
  };
  const mx = await make(catX, `X ${label}`);
  const my = await make(catY, `Y ${label}`);
  return { x, y, a, b, c, catX, catY, px: mx.product, py: my.product, categoryX: mx.category, categoryY: my.category };
}

const carry = (storeId: string, catalogId: string, productId: string) => db.insert(storeProducts).values({ storeId, catalogId, productId });

async function faceOf(storeId: string) {
  const fixtureId = randomUUID();
  const faceId = randomUUID();
  await db.insert(fixtures).values({ id: fixtureId, storeId, type: "table", name: "T", x: 100, y: 100, width: 72, depth: 36 });
  await db.insert(fixtureFaces).values({ id: faceId, storeId, fixtureId, side: "top", columns: 6, rows: 3 });
  return faceId;
}

const placement = (storeId: string, productId: string, faceId: string) =>
  db.insert(productLocations).values({ storeId, productId, presentation: "folded", faceId, col: 0, row: 0, colSpan: 2, rowSpan: 2 });

describe("helpers", () => {
  it("find a store's catalog and a company's catalog, and refuse an empty id", async () => {
    const t = await setup("h");
    expect(await catalogIdFor(t.a)).toBe(t.catX);
    expect(await catalogIdForCompany(t.y.id)).toBe(t.catY);
    await expect(withCatalog("", [db.select().from(products)])).rejects.toThrow(/catalog id/);
  });
});

describe("withStore and the catalog", () => {
  it("reads its own company's products and never another company's", async () => {
    const t = await setup("ws");
    const [rows] = await withStore(t.a, [db.select({ id: products.id }).from(products)]);
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(t.px);
    expect(ids).not.toContain(t.py);
    const [other] = await withStore(t.c, [db.select({ id: products.id }).from(products)]);
    expect(other.map((r) => r.id)).toContain(t.py);
    expect(other.map((r) => r.id)).not.toContain(t.px);
  });

  it("does not leak the catalog from an earlier call for another store", async () => {
    const t = await setup("leak");
    await withStore(t.a, [db.select({ id: products.id }).from(products)]);
    const [rows] = await withStore(t.c, [db.select({ id: products.id }).from(products)]);
    expect(rows.map((r) => r.id)).not.toContain(t.px);
    expect(rows.map((r) => r.id)).toContain(t.py);
  });

  it("cannot insert a product into another company's catalog", async () => {
    const t = await setup("wsins");
    expect(
      await dbRefusal(withStore(t.a, [db.insert(products).values({ catalogId: t.catY, categoryId: t.categoryY, name: "Smuggled", color: "Red" })])),
    ).toMatch(/row-level security policy for table "products"/);
  });

  it("cannot read or update a sibling store's store_products", async () => {
    const t = await setup("sp");
    await carry(t.a, t.catX, t.px);
    await carry(t.b, t.catX, t.px);
    const [mine, theirs] = await withStore(t.a, [
      db.select().from(storeProducts).where(eq(storeProducts.storeId, t.a)),
      db.select().from(storeProducts).where(eq(storeProducts.storeId, t.b)),
    ]);
    expect(mine).toHaveLength(1);
    expect(theirs).toEqual([]);
    const [updated] = await withStore(t.a, [
      db.update(storeProducts).set({ status: "sold_out" }).where(eq(storeProducts.storeId, t.b)).returning({ id: storeProducts.productId }),
    ]);
    expect(updated).toEqual([]);
    const [row] = await db
      .select({ status: storeProducts.status })
      .from(storeProducts)
      .where(and(eq(storeProducts.storeId, t.b), eq(storeProducts.productId, t.px)));
    expect(row.status).toBe("in_stock");
  });

  it("refuses to place a product the store does not carry", async () => {
    const t = await setup("unc");
    const faceId = await faceOf(t.a);
    expect(await dbRefusal(withStore(t.a, [placement(t.a, t.px, faceId)]))).toMatch(/product_locations_product_fk/);
    // Carried by the sibling store only: still not this store's.
    await carry(t.b, t.catX, t.px);
    expect(await dbRefusal(withStore(t.a, [placement(t.a, t.px, faceId)]))).toMatch(/product_locations_product_fk/);
  });

  it("refuses to carry another catalog's product, and to delete a placed carried row", async () => {
    const t = await setup("keys");
    expect(
      await dbRefusal(withStore(t.a, [db.insert(storeProducts).values({ storeId: t.a, catalogId: t.catX, productId: t.py })])),
    ).toMatch(/store_products_product_fk/);
    await carry(t.a, t.catX, t.px);
    const [placed] = await withStore(t.a, [placement(t.a, t.px, await faceOf(t.a)).returning({ id: productLocations.id })]);
    expect(placed).toHaveLength(1);
    expect(
      await dbRefusal(withStore(t.a, [db.delete(storeProducts).where(and(eq(storeProducts.storeId, t.a), eq(storeProducts.productId, t.px)))])),
    ).toMatch(/product_locations_product_fk/);
  });
});

describe("withCatalog", () => {
  it("reads its catalog's products only, and can insert into it", async () => {
    const t = await setup("wc");
    const [rows] = await withCatalog(t.catX, [db.select({ id: products.id }).from(products)]);
    expect(rows.map((r) => r.id)).toContain(t.px);
    expect(rows.map((r) => r.id)).not.toContain(t.py);
    const [added] = await withCatalog(t.catX, [
      db.insert(products).values({ catalogId: t.catX, categoryId: t.categoryX, name: "New", color: "Blue" }).returning({ id: products.id }),
    ]);
    expect(added).toHaveLength(1);
  });

  it("cannot insert into another catalog", async () => {
    const t = await setup("wcins");
    expect(
      await dbRefusal(withCatalog(t.catX, [db.insert(products).values({ catalogId: t.catY, categoryId: t.categoryY, name: "Smuggled", color: "Red" })])),
    ).toMatch(/row-level security policy for table "products"/);
  });

  it("cannot read or insert store_products", async () => {
    const t = await setup("wcsp");
    await carry(t.a, t.catX, t.px);
    const [rows] = await withCatalog(t.catX, [db.select().from(storeProducts)]);
    expect(rows).toEqual([]);
    expect(
      await dbRefusal(withCatalog(t.catX, [db.insert(storeProducts).values({ storeId: t.b, catalogId: t.catX, productId: t.px })])),
    ).toMatch(/row-level security policy for table "store_products"/);
  });
});
