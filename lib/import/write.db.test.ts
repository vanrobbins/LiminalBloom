// Product import against the dev database (0.8.6 spec §8): the batch, the lock, the carry, the catalog walls.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, products, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dropPeople } from "@/lib/access/test-roles";
import { catalogOf, dropStores, makeStore } from "@/lib/products/test-stores";

import type { ImportCells } from "./check";
import { importLockKey, importProducts, importSetup, type ImportTarget } from "./write";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const cells = (row: number, over: Partial<ImportCells> = {}): ImportCells => ({
  row, name: `Item ${row}`, styleNumber: "", brand: "", category: "Hats", color: "Navy", price: "", ...over,
});
async function standalone(label: string): Promise<ImportTarget & { kind: "store" }> {
  const storeId = await makeStore(label);
  return { kind: "store", storeId, catalogId: await catalogOf(storeId) };
}
const productsOf = (catalogId: string) => db.select().from(products).where(eq(products.catalogId, catalogId));

describe("importProducts", () => {
  it("standalone: inserts the products, carries them In stock, makes new categories with defaults and reuses an existing one", async () => {
    const t = await standalone("imp-store");
    await db.insert(productCategories).values({ catalogId: t.catalogId, name: "Tops" });
    const out = await importProducts(t, [
      cells(2, { category: "tops", styleNumber: "S-1", brand: "Acme", price: "$48.50" }),
      cells(3, { category: "Hats" }),
      cells(4, { category: "HATS", name: "Cap" }),
    ]);
    expect(out).toEqual({ status: "saved", imported: 3, skipped: [] });
    const rows = await productsOf(t.catalogId);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.styleNumber === "S-1")).toMatchObject({ brand: "Acme", priceCents: 4850, color: "Navy" });
    const carried = await db.select().from(storeProducts).where(eq(storeProducts.storeId, t.storeId));
    expect(carried).toHaveLength(3);
    expect(carried.every((c) => c.status === "in_stock" && c.carriedBy === "store" && c.quantity === null)).toBe(true);
    const cats = await db.select().from(productCategories).where(eq(productCategories.catalogId, t.catalogId));
    expect(cats.map((c) => c.name).sort()).toEqual(["Hats", "Tops"]);
    expect(cats.find((c) => c.name === "Hats")).toMatchObject({ sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, foldedRows: 2, sizeRange: "" });
  });

  it("refuses a batch that would take the catalog past its cap, writes nothing, and takes one that fits exactly", async () => {
    const t = await standalone("imp-cap");
    await importProducts(t, [cells(2), cells(3)], 3);
    expect(await importProducts(t, [cells(4, { name: "New A" }), cells(5, { name: "New B", category: "Socks" })], 3)).toEqual({ status: "over-cap", cap: 3 });
    expect(await productsOf(t.catalogId)).toHaveLength(2);
    expect(await db.select().from(productCategories).where(eq(productCategories.catalogId, t.catalogId))).toHaveLength(1);
    expect(await db.select().from(storeProducts).where(eq(storeProducts.storeId, t.storeId))).toHaveLength(2);
    expect(await importProducts(t, [cells(4, { name: "New A" })], 3)).toMatchObject({ status: "saved", imported: 1 });
  });

  it("skips a product already there and reports it, and the rest come in; a row failing the schema never does", async () => {
    const t = await standalone("imp-dupes");
    await importProducts(t, [cells(2, { styleNumber: "A-1" }), cells(3, { name: "Tee", color: "Sand" })]);
    const out = await importProducts(t, [
      cells(2, { styleNumber: "a-1", name: "Other" }), cells(3, { name: "tee ", color: "SAND" }), cells(4, { name: "Fresh" }),
      cells(5, { name: "Bad price", price: "abc" }),
    ]);
    expect(out).toMatchObject({ status: "saved", imported: 1 });
    expect(out.status === "saved" && out.skipped.map((s) => [s.row, s.reason])).toEqual([
      [2, "Already in the catalog (style a-1)"], [3, "Already in the catalog (tee · SAND)"], [5, "Enter a price like 48 or 48.50."],
    ]);
    expect((await productsOf(t.catalogId)).map((p) => p.name).sort()).toEqual(["Fresh", "Item 2", "Tee"]);
  });

  it("a skipped row's new category is not created", async () => {
    const t = await standalone("imp-latecat");
    await importProducts(t, [cells(2, { styleNumber: "L-1" })]);
    const out = await importProducts(t, [cells(2, { styleNumber: "l-1", category: "Ghosts" }), cells(3, { category: "Hats", name: "Other" })]);
    expect(out).toMatchObject({ imported: 1 });
    const cats = await db.select().from(productCategories).where(eq(productCategories.catalogId, t.catalogId));
    expect(cats.map((c) => c.name)).toEqual(["Hats"]);
  });

  it("waits for another import of the same catalog to finish (the lock)", async () => {
    const t = await standalone("imp-lock");
    // Stands in for a long import: holds the catalog's lock for 4 s.
    const holder = withStore(t.storeId, [
      db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${importLockKey(t.catalogId)}, 0))`),
      db.execute(sql`select pg_sleep(4)`),
    ] as const);
    await new Promise((r) => setTimeout(r, 500));
    const started = Date.now();
    const out = await importProducts(t, [cells(2)]);
    const waited = Date.now() - started;
    await holder;
    expect(out).toMatchObject({ imported: 1 });
    expect(waited).toBeGreaterThan(3000);
  }, 60_000);

  it("another catalog's products and categories are invisible and untouched", async () => {
    const a = await standalone("imp-wall-a");
    const b = await standalone("imp-wall-b");
    await importProducts(a, [cells(2, { styleNumber: "SAME", name: "In A" })]);
    const setup = await importSetup(b);
    expect(setup.status === "ok" && setup.existing.styles).toEqual([]);
    expect(await importProducts(b, [cells(2, { styleNumber: "same", name: "In B" })])).toMatchObject({ imported: 1 });
    expect(await productsOf(a.catalogId)).toHaveLength(1);
    expect((await db.select().from(productCategories).where(eq(productCategories.catalogId, a.catalogId))).map((c) => c.name)).toEqual(["Hats"]);
  });

  it("company: lands in the catalog and carries nothing", async () => {
    const company = await makeCompany("imp-co");
    const t: ImportTarget = { kind: "company", catalogId: await catalogIdForCompany(company.id) };
    expect(await importProducts(t, [cells(2), cells(3)])).toMatchObject({ imported: 2 });
    expect(await productsOf(t.catalogId)).toHaveLength(2);
    expect(await db.select().from(storeProducts).where(eq(storeProducts.catalogId, t.catalogId))).toEqual([]);
  });

  it("a store of a company is refused", async () => {
    const company = await makeCompany("imp-co-refused");
    const member = await makeCompanyStore(company.id, null, "imp-co-store");
    const t: ImportTarget = { kind: "store", storeId: member.store, catalogId: await catalogOf(member.store) };
    expect(await importSetup(t)).toEqual({ status: "set-by-company" });
    expect(await importProducts(t, [cells(2)])).toEqual({ status: "set-by-company" });
    expect(await productsOf(t.catalogId)).toEqual([]);
  });

  it("takes 2,000 rows in one call", async () => {
    const t = await standalone("imp-2000");
    const file = Array.from({ length: 2000 }, (_, i) => cells(i + 2, { name: `Bulk ${i}`, styleNumber: i % 2 ? `B-${i}` : "", category: `Cat ${i % 25}` }));
    const started = Date.now();
    const out = await importProducts(t, file);
    console.info(`import 2,000 rows: ${Date.now() - started} ms`);
    expect(out).toMatchObject({ imported: 2000, skipped: [] });
    expect(await productsOf(t.catalogId)).toHaveLength(2000);
  }, 60_000);
});
