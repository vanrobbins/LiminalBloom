// Migration 0026 against the dev database: what it left behind, its collision guard (read from the file), and the keys that make a store carry only its own catalog's products.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import {
  catalogAssignments,
  fixtureFaces,
  fixtures,
  productCategories,
  productLocations,
  products,
  storeProducts,
} from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { catalogOf, dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** Postgres reports a refused row with the constraint's name in the error or its cause. */
const refusedBy = async (constraint: string, run: () => Promise<unknown>) => {
  const error = await run().then(
    () => null,
    (e: unknown) => e as { message?: string; cause?: { message?: string; constraint?: string } },
  );
  expect(error, `expected ${constraint} to refuse the row`).not.toBeNull();
  expect(`${error?.message} ${error?.cause?.message} ${error?.cause?.constraint}`).toContain(constraint);
};

describe("after migration 0026", () => {
  it("gives every store one catalog and every product a carried row of its own catalog", async () => {
    // drizzle records the journal's `when` (when the migration was generated) as the applied time, so it cannot say which rows
    // existed when it ran. On a fresh or reseeded database every row is newer than that, so a time cutoff counts nothing.
    // Stores therefore hold for every store older than a grace period (a store being created right now may not have its
    // catalog row yet), whenever it was made: a later code path that creates one without a catalog is caught here too.
    const stores = await db.execute(sql`select count(*)::int as n from organization o where o.created_at < now() - interval '10 minutes' and (select count(*) from store_catalogs sc where sc.store_id = o.id) <> 1`);
    expect(stores.rows[0].n).toBe(0);
    // Products are only checked for the rows the migration backfilled: later ones belong to other tests and seeds (a
    // killed seed leaves a product no store carries). On a fresh database this part has no rows to check.
    const journal = JSON.parse(readFileSync(resolve("db/migrations/meta/_journal.json"), "utf8")) as { entries: { tag: string; when: number }[] };
    const written = new Date(journal.entries.find((e) => e.tag === "0026_shared_catalog")!.when).toISOString();
    const uncarried = await db.execute(sql`select count(*)::int as n from products p where p.created_at < ${written}::timestamptz and not exists (select 1 from store_products sp where sp.product_id = p.id)`);
    expect(uncarried.rows[0].n).toBe(0);
    const crossed = await db.execute(sql`select count(*)::int as n from store_products sp join store_catalogs sc on sc.store_id = sp.store_id where sc.catalog_id <> sp.catalog_id`);
    expect(crossed.rows[0].n).toBe(0);
  });

  it("leaves products without status and store_id, and moves them to catalog_id", async () => {
    const rows = await db.execute(sql`select column_name from information_schema.columns where table_name = 'products' and column_name in ('status', 'store_id', 'catalog_id')`);
    expect(rows.rows.map((r) => r.column_name)).toEqual(["catalog_id"]);
  });
});

describe("the collision guard", () => {
  const guard = () => {
    const statement = readFileSync(resolve("db/migrations/0026_shared_catalog.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => s.includes("DO $$"));
    if (!statement) throw new Error("The guard is not where this test expects it");
    return statement.replace(/^(--.*\n)+/, "").replace(/;$/, "");
  };

  /**
   * Runs the seed statements, then the guard, then a division by zero, as one batch: Postgres rolls all of it back
   * when a statement fails, so nothing stays. Returns the message of the statement that failed (the guard's, or the zero).
   */
  async function guardSays(seed: (catalogId: string, categoryId: string) => BatchItem<"pg">[]) {
    const store = await makeStore("c1-guard");
    const catalogId = await catalogOf(store);
    const categoryId = randomUUID();
    const error = await db
      .batch([
        db.insert(productCategories).values({ id: categoryId, catalogId, name: "Guarded" }),
        ...seed(catalogId, categoryId),
        db.execute(sql.raw(guard())),
        db.execute(sql`select 1 / 0`),
      ] as [BatchItem<"pg">, ...BatchItem<"pg">[]])
      .then(
        () => null,
        (e: { message?: string; cause?: { message?: string } }) => e,
      );
    expect(error).not.toBeNull();
    expect(await db.select({ id: productCategories.id }).from(productCategories).where(eq(productCategories.id, categoryId))).toEqual([]);
    return `${error?.message} ${error?.cause?.message}`;
  }

  it("raises for two products whose style numbers differ only in case and spaces", async () => {
    const message = await guardSays((catalogId, categoryId) => [
      db.insert(products).values({ catalogId, categoryId, name: "One", color: "Black", styleNumber: "C1-DUP" }),
      db.insert(products).values({ catalogId, categoryId, name: "Two", color: "Black", styleNumber: " c1-dup " }),
    ]);
    expect(message).toContain("share a style number");
  });

  it("raises for two categories whose names differ only in case and spaces", async () => {
    const message = await guardSays((catalogId) => [
      db.insert(productCategories).values({ catalogId, name: "C1-Cat" }),
      db.insert(productCategories).values({ catalogId, name: " c1-cat " }),
    ]);
    expect(message).toContain("share a name");
  });

  it("stays quiet when nothing collides", async () => {
    expect(await guardSays(() => [])).not.toContain("0026");
  });
});

describe("the catalog keys", () => {
  async function setup(label: string) {
    const company = await makeCompany(label);
    const a = (await makeCompanyStore(company.id, null, `${label}-a`)).store;
    const b = (await makeCompanyStore(company.id, null, `${label}-b`)).store;
    const standalone = await makeStore(`${label}-s`);
    const catalogId = await catalogOf(a);
    expect(await catalogOf(b)).toBe(catalogId);
    const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
    const product = async (name: string) =>
      (await db.insert(products).values({ catalogId, categoryId: category.id, name, color: "Black" }).returning({ id: products.id }))[0].id;
    const carry = (store: string, productId: string) => db.insert(storeProducts).values({ storeId: store, catalogId, productId });
    const face = async (store: string) => {
      const fixtureId = randomUUID();
      await db.insert(fixtures).values({ id: fixtureId, storeId: store, type: "table", name: "T", x: 100, y: 100, width: 72, depth: 36 });
      const faceId = randomUUID();
      await db.insert(fixtureFaces).values({ id: faceId, storeId: store, fixtureId, side: "top", columns: 6, rows: 3 });
      return faceId;
    };
    const place = (store: string, productId: string, faceId: string) =>
      db.insert(productLocations).values({ storeId: store, productId, presentation: "folded", faceId, col: 0, row: 0, colSpan: 2, rowSpan: 2 });
    return { company, a, b, standalone, catalogId, product, carry, face, place };
  }

  it("refuses to place a product the store does not carry", async () => {
    const t = await setup("c1-uncarried");
    const p = await t.product("Uncarried");
    await refusedBy("product_locations_product_fk", async () => t.place(t.a, p, await t.face(t.a)));
  });

  it("refuses a store carrying another catalog's product", async () => {
    const t = await setup("c1-other");
    const p = await t.product("Company only");
    await refusedBy("store_products_store_catalog_fk", () => t.carry(t.standalone, p));
  });

  it("refuses to remove a carried row that is placed, and leaves the other store's row alone", async () => {
    const t = await setup("c1-restrict");
    const p = await t.product("Placed");
    await t.carry(t.a, p);
    await t.carry(t.b, p);
    await t.place(t.a, p, await t.face(t.a));
    await refusedBy("product_locations_product_fk", () => db.delete(storeProducts).where(sql`${storeProducts.storeId} = ${t.a} and ${storeProducts.productId} = ${p}`));

    const q = await t.product("Unplaced");
    await t.carry(t.a, q);
    await t.carry(t.b, q);
    await db.delete(storeProducts).where(sql`${storeProducts.storeId} = ${t.a} and ${storeProducts.productId} = ${q}`);
    const left = await db.select({ storeId: storeProducts.storeId }).from(storeProducts).where(eq(storeProducts.productId, q));
    expect(left).toEqual([{ storeId: t.b }]);
  });

  it("keeps each store's status of one product apart", async () => {
    const t = await setup("c1-status");
    const p = await t.product("Shared");
    await t.carry(t.a, p);
    await t.carry(t.b, p);
    await db.update(storeProducts).set({ status: "sold_out" }).where(sql`${storeProducts.storeId} = ${t.a} and ${storeProducts.productId} = ${p}`);
    const rows = await db.select({ storeId: storeProducts.storeId, status: storeProducts.status }).from(storeProducts).where(eq(storeProducts.productId, p));
    expect(Object.fromEntries(rows.map((r) => [r.storeId, r.status]))).toEqual({ [t.a]: "sold_out", [t.b]: "in_stock" });
  });

  it("still deletes a whole store that has places", async () => {
    const store = await makeStore("c1-whole");
    const fixtures = await seedStoreFixtures(store);
    await db.delete(organization).where(eq(organization.id, store));
    expect(await db.select({ id: productLocations.id }).from(productLocations).where(eq(productLocations.id, fixtures.locationId))).toEqual([]);
    expect(await db.select({ id: products.id }).from(products).where(eq(products.id, fixtures.productId))).toHaveLength(0);
  });

  it("refuses an 'all' assignment with a group and a 'region' one without", async () => {
    const t = await setup("c1-assign");
    const p = await t.product("Assigned");
    await refusedBy("catalog_assignments_group_id", () => db.insert(catalogAssignments).values({ catalogId: t.catalogId, productId: p, groupKind: "all", groupId: "r1" }));
    await refusedBy("catalog_assignments_group_id", () => db.insert(catalogAssignments).values({ catalogId: t.catalogId, productId: p, groupKind: "region", groupId: null }));
    await db.insert(catalogAssignments).values({ catalogId: t.catalogId, productId: p, groupKind: "all" });
    await refusedBy("catalog_assignments_unique", () => db.insert(catalogAssignments).values({ catalogId: t.catalogId, productId: p, groupKind: "all" }));
  });
});
