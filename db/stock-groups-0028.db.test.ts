// Migration 0028 against the dev database: volume groups, climate, quantity, styles, sizes and the stock ledger.
// What it left empty, the checks and keys it added, the insert-only ledger, row-level security, and the
// stock.report data step (read from the file). Postgres is the thing under test, so nothing here is mocked.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  catalogAssignments,
  productCategories,
  productSizes,
  productStyles,
  products,
  regions,
  roleDefinitions,
  stockAllocations,
  stockMovements,
  stockReportLines,
  stockReports,
  storeProducts,
  storeProfiles,
  storeSizeStock,
  volumeGroups,
} from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { catalogOf, dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** A store with one carried product (and the catalog around it). */
async function carrying(label: string) {
  const store = await makeStore(label);
  const catalogId = await catalogOf(store);
  const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const product = async (name: string, extra: Partial<typeof products.$inferInsert> = {}) =>
    (await db.insert(products).values({ catalogId, categoryId: category.id, name, color: "Navy", ...extra }).returning({ id: products.id }))[0].id;
  const productId = await product("Linen pant");
  await db.insert(storeProducts).values({ storeId: store, catalogId, productId });
  return { store, catalogId, categoryId: category.id, productId, product };
}

const report = async (storeId: string, weekStart = "2026-11-23") =>
  (await db.insert(stockReports).values({ storeId, weekStart, fileName: "log.csv", submittedByName: "Jo" }).returning({ id: stockReports.id }))[0].id;
const movement = (storeId: string, productId: string, reportId: string, delta = 5) =>
  ({ storeId, productId, kind: "report", delta, quantityAfter: delta, reportId, actorName: "Jo" }) as const;

describe("after migration 0028", () => {
  // Rows older than the run, and (for quantity) with no ledger or log line: a number the seed or a report wrote later
  // has one, so only a number nothing explains counts against the migration.
  it("leaves quantity empty on every carried row", async () => {
    const rows = await db.execute(sql`select count(*)::int as n from store_products sp where sp.created_at < now() - interval '10 minutes' and sp.quantity is not null
      and not exists (select 1 from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id)
      and not exists (select 1 from stock_report_lines l where l.store_id = sp.store_id and l.product_id = sp.product_id)`);
    expect(rows.rows[0].n).toBe(0);
  });

  it("keeps the climate and volume columns empty on existing rows", async () => {
    // Only rows older than the run: other tests set groups on the stores and regions they make, in parallel.
    const rows = await db.execute(sql`select (select count(*)::int from regions where climate is not null and created_at < now() - interval '10 minutes') as r, (select count(*)::int from store_profiles where created_at < now() - interval '10 minutes' and (volume_group_id is not null or climate_override is not null)) as s`);
    expect(rows.rows[0]).toEqual({ r: 0, s: 0 });
  });
});

describe("the checks", () => {
  it("holds a quantity to 0 to 99,999, here and per size", async () => {
    const t = await carrying("sg-qty");
    const where = and(eq(storeProducts.storeId, t.store), eq(storeProducts.productId, t.productId));
    expect(await dbRefusal(db.update(storeProducts).set({ quantity: -1 }).where(where))).toMatch(/store_products_quantity/);
    expect(await dbRefusal(db.update(storeProducts).set({ quantity: 100000 }).where(where))).toMatch(/store_products_quantity/);
    await db.update(storeProducts).set({ quantity: 0 }).where(where);
    await db.update(storeProducts).set({ quantity: 99999 }).where(where);
    const [size] = await db.insert(productSizes).values({ catalogId: t.catalogId, productId: t.productId, label: "30" }).returning({ id: productSizes.id });
    expect(await dbRefusal(db.insert(storeSizeStock).values({ storeId: t.store, productId: t.productId, sizeId: size.id, quantity: -1 }))).toMatch(/store_size_stock_quantity/);
  });

  it("refuses a log line with neither number, and a movement with no source", async () => {
    const t = await carrying("sg-lines");
    const reportId = await report(t.store);
    expect(await dbRefusal(db.insert(stockReportLines).values({ reportId, storeId: t.store, productId: t.productId }))).toMatch(/stock_report_lines_has_value/);
    expect(await dbRefusal(db.insert(stockReportLines).values({ reportId, storeId: t.store, productId: t.productId, onHand: 100000 }))).toMatch(/stock_report_lines_on_hand/);
    await db.insert(stockReportLines).values({ reportId, storeId: t.store, productId: t.productId, sold: 4 });
    expect(await dbRefusal(db.insert(stockMovements).values({ ...movement(t.store, t.productId, reportId), reportId: null }))).toMatch(/stock_movements_source/);
    expect(await dbRefusal(db.insert(stockMovements).values({ ...movement(t.store, t.productId, reportId), quantityAfter: -1 }))).toMatch(/stock_movements_quantity_after/);
  });

  it("allows one current log per store and week, and any number of replaced ones", async () => {
    const t = await carrying("sg-week");
    await report(t.store, "2026-11-16");
    expect(await dbRefusal(report(t.store, "2026-11-16"))).toMatch(/stock_reports_current_unique/);
    await db.insert(stockReports).values({ storeId: t.store, weekStart: "2026-11-16", state: "replaced", fileName: "old.csv", submittedByName: "Jo" });
    expect(await dbRefusal(db.insert(stockReports).values({ storeId: t.store, weekStart: "2026-11-09", state: "late", fileName: "x.csv", submittedByName: "Jo" }))).toMatch(/stock_reports_state/);
  });

  it("makes a send carry one amount: a single number or one per volume group", async () => {
    const co = await makeCompany("sg-alloc");
    const t = await carrying("sg-alloc");
    const base = { companyId: co.id, catalogId: t.catalogId, productId: t.productId, targetKind: "all", targetName: "All stores", storesReached: 1, storesSkipped: 0, actorName: "Jo" };
    expect(await dbRefusal(db.insert(stockAllocations).values({ ...base, requestId: crypto.randomUUID() }))).toMatch(/stock_allocations_one_amount/);
    expect(await dbRefusal(db.insert(stockAllocations).values({ ...base, requestId: crypto.randomUUID(), quantityPerStore: 0 }))).toMatch(/stock_allocations_quantity_per_store/);
    await db.insert(stockAllocations).values({ ...base, requestId: crypto.randomUUID(), quantityPerStore: 12 });
  });
});

describe("volume groups and climate", () => {
  it("refuses a store given another company's volume group", async () => {
    const mine = await makeCompany("sg-vg-mine");
    const other = await makeCompany("sg-vg-other");
    const [foreign] = await db.insert(volumeGroups).values({ companyId: other.id, name: "High" }).returning({ id: volumeGroups.id });
    const store = (await makeCompanyStore(mine.id, null, "sg-vg")).store;
    expect(await dbRefusal(db.update(storeProfiles).set({ volumeGroupId: foreign.id }).where(eq(storeProfiles.storeId, store)))).toMatch(/store_profiles_volume_group_fk/);
  });

  it("keeps two groups of a company from sharing a name in any case", async () => {
    const co = await makeCompany("sg-vg-name");
    await db.insert(volumeGroups).values({ companyId: co.id, name: "High" });
    expect(await dbRefusal(db.insert(volumeGroups).values({ companyId: co.id, name: "HIGH" }))).toMatch(/volume_groups_company_name_unique/);
    expect(await dbRefusal(db.insert(volumeGroups).values({ companyId: co.id, name: "" }))).toMatch(/volume_groups_name_length/);
  });

  it("clears only volume_group_id when the group is deleted: the store stays in the company", async () => {
    const co = await makeCompany("sg-vg-del");
    const [group] = await db.insert(volumeGroups).values({ companyId: co.id, name: "Low" }).returning({ id: volumeGroups.id });
    const store = (await makeCompanyStore(co.id, null, "sg-vg-del")).store;
    await db.update(storeProfiles).set({ volumeGroupId: group.id }).where(eq(storeProfiles.storeId, store));
    await db.delete(volumeGroups).where(eq(volumeGroups.id, group.id));
    const [row] = await db.select().from(storeProfiles).where(eq(storeProfiles.storeId, store));
    expect([row.companyId, row.volumeGroupId]).toEqual([co.id, null]);
  });

  it("takes climate values from the three, on a region, a store and an assignment", async () => {
    const co = await makeCompany("sg-climate");
    expect(await dbRefusal(db.execute(sql`insert into regions (company_id, name, climate) values (${co.id}, 'Bad', 'arctic')`))).toMatch(/invalid input value for enum store_climate/);
    await db.insert(regions).values({ companyId: co.id, name: "West", climate: "cold" });

    const t = await carrying("sg-climate");
    const base = { catalogId: t.catalogId, productId: t.productId };
    await db.insert(catalogAssignments).values({ ...base, groupKind: "climate", groupId: "cold" });
    expect(await dbRefusal(db.insert(catalogAssignments).values({ ...base, groupKind: "climate", groupId: "arctic" }))).toMatch(/catalog_assignments_climate_id/);
    expect(await dbRefusal(db.insert(catalogAssignments).values({ ...base, groupKind: "climate", groupId: null }))).toMatch(/catalog_assignments_group_id/);
    await db.insert(catalogAssignments).values({ ...base, groupKind: "volume", groupId: crypto.randomUUID() });
    expect(await dbRefusal(db.insert(catalogAssignments).values({ ...base, groupKind: "size", groupId: "x" }))).toMatch(/catalog_assignments_group_kind/);
  });
});

describe("styles and sizes", () => {
  it("refuses a colorway pointing at another catalog's style, and clears only style_id when a style goes", async () => {
    const a = await carrying("sg-style-a");
    const b = await carrying("sg-style-b");
    const [foreign] = await db.insert(productStyles).values({ catalogId: a.catalogId, name: "Linen pant" }).returning({ id: productStyles.id });
    expect(await dbRefusal(db.update(products).set({ styleId: foreign.id }).where(eq(products.id, b.productId)))).toMatch(/products_style_fk/);

    await db.update(products).set({ styleId: foreign.id, colorwayPosition: 0 }).where(eq(products.id, a.productId));
    await db.delete(productStyles).where(eq(productStyles.id, foreign.id));
    const [row] = await db.select({ catalogId: products.catalogId, styleId: products.styleId }).from(products).where(eq(products.id, a.productId));
    expect([row.catalogId, row.styleId]).toEqual([a.catalogId, null]);
  });

  it("keeps a style number unique per catalog, in any case", async () => {
    const a = await carrying("sg-num-a");
    const b = await carrying("sg-num-b");
    await db.insert(productStyles).values({ catalogId: a.catalogId, name: "One", styleNumber: "4471" });
    await db.insert(productStyles).values({ catalogId: a.catalogId, name: "Two" });
    await db.insert(productStyles).values({ catalogId: a.catalogId, name: "Three" });
    await db.insert(productStyles).values({ catalogId: b.catalogId, name: "Other catalog", styleNumber: "4471" });
    expect(await dbRefusal(db.insert(productStyles).values({ catalogId: a.catalogId, name: "Dup", styleNumber: "4471" }))).toMatch(/product_styles_number_unique/);
  });

  it("keeps a size SKU unique per catalog, in any case, and a label unique per colorway", async () => {
    const a = await carrying("sg-sku-a");
    const b = await carrying("sg-sku-b");
    const second = await a.product("Sand pant", { color: "Sand" });
    await db.insert(productSizes).values({ catalogId: a.catalogId, productId: a.productId, label: "30", sku: "SKU-30" });
    await db.insert(productSizes).values({ catalogId: a.catalogId, productId: a.productId, label: "32" });
    await db.insert(productSizes).values({ catalogId: a.catalogId, productId: a.productId, label: "34" });
    expect(await dbRefusal(db.insert(productSizes).values({ catalogId: a.catalogId, productId: second, label: "30", sku: "sku-30" }))).toMatch(/product_sizes_sku_unique/);
    expect(await dbRefusal(db.insert(productSizes).values({ catalogId: a.catalogId, productId: a.productId, label: "m" }).then(() => db.insert(productSizes).values({ catalogId: a.catalogId, productId: a.productId, label: "M" })))).toMatch(/product_sizes_label_unique/);
    await db.insert(productSizes).values({ catalogId: b.catalogId, productId: b.productId, label: "30", sku: "SKU-30" });
  });

  it("refuses a size on a product of another catalog", async () => {
    const a = await carrying("sg-sizex-a");
    const b = await carrying("sg-sizex-b");
    expect(await dbRefusal(db.insert(productSizes).values({ catalogId: a.catalogId, productId: b.productId, label: "30" }))).toMatch(/product_sizes_product_fk/);
  });

  it("takes a colorway's sizes and size stock with it", async () => {
    const t = await carrying("sg-sizedel");
    const [size] = await db.insert(productSizes).values({ catalogId: t.catalogId, productId: t.productId, label: "30" }).returning({ id: productSizes.id });
    await db.insert(storeSizeStock).values({ storeId: t.store, productId: t.productId, sizeId: size.id, quantity: 4 });
    await db.delete(products).where(eq(products.id, t.productId));
    expect(await db.select().from(productSizes).where(eq(productSizes.id, size.id))).toEqual([]);
    expect(await db.select().from(storeSizeStock).where(eq(storeSizeStock.sizeId, size.id))).toEqual([]);
  });
});

describe("the ledger", () => {
  it("refuses to update or delete a movement, as the owner", async () => {
    const t = await carrying("sg-ledger");
    const reportId = await report(t.store);
    const [row] = await db.insert(stockMovements).values(movement(t.store, t.productId, reportId)).returning({ id: stockMovements.id });
    expect(await dbRefusal(db.update(stockMovements).set({ delta: 99 }).where(eq(stockMovements.id, row.id)))).toMatch(/stock_movements is insert-only \(UPDATE refused\)/);
    expect(await dbRefusal(db.delete(stockMovements).where(eq(stockMovements.id, row.id)))).toMatch(/stock_movements is insert-only \(DELETE refused\)/);
    expect(await db.select().from(stockMovements).where(eq(stockMovements.id, row.id))).toHaveLength(1);
  });

  it("has the guard on rows and on truncate", async () => {
    const rows = await db.execute(sql`select tgname from pg_trigger where tgrelid = 'stock_movements'::regclass and not tgisinternal order by tgname`);
    expect(rows.rows.map((r) => r.tgname)).toEqual(["stock_movements_insert_only_row", "stock_movements_insert_only_truncate"]);
  });

  it("still lets a store_products delete take its movements and log lines", async () => {
    const t = await carrying("sg-cascade");
    const reportId = await report(t.store);
    await db.insert(stockReportLines).values({ reportId, storeId: t.store, productId: t.productId, onHand: 5 });
    const [row] = await db.insert(stockMovements).values(movement(t.store, t.productId, reportId)).returning({ id: stockMovements.id });
    await db.delete(storeProducts).where(and(eq(storeProducts.storeId, t.store), eq(storeProducts.productId, t.productId)));
    expect(await db.select().from(stockMovements).where(eq(stockMovements.id, row.id))).toEqual([]);
    expect(await db.select().from(stockReportLines).where(eq(stockReportLines.reportId, reportId))).toEqual([]);
    expect(await db.select().from(stockReports).where(eq(stockReports.id, reportId))).toHaveLength(1);
  });

  it("still lets a company send's record go with its movements, and a store go with its ledger", async () => {
    const co = await makeCompany("sg-alloc-del");
    const t = await carrying("sg-alloc-del");
    const [allocation] = await db
      .insert(stockAllocations)
      .values({ companyId: co.id, catalogId: t.catalogId, productId: t.productId, targetKind: "all", targetName: "All stores", quantityPerStore: 3, storesReached: 1, storesSkipped: 0, requestId: crypto.randomUUID(), actorName: "Jo" })
      .returning({ id: stockAllocations.id });
    const [row] = await db
      .insert(stockMovements)
      .values({ storeId: t.store, productId: t.productId, kind: "allocation", delta: 3, quantityAfter: 3, allocationId: allocation.id, actorName: "Jo" })
      .returning({ id: stockMovements.id });
    await db.delete(stockAllocations).where(eq(stockAllocations.id, allocation.id));
    expect(await db.select().from(stockMovements).where(eq(stockMovements.id, row.id))).toEqual([]);
  });
});

describe("row-level security", () => {
  it("keeps app_store_user out of volume_groups and stock_allocations", async () => {
    const store = await makeStore("sg-rls-none");
    for (const name of ["volume_groups", "stock_allocations"]) {
      expect(await dbRefusal(withStore(store, [db.execute(sql.raw(`select * from ${name}`))]))).toMatch(new RegExp(`permission denied for table ${name}`));
    }
    const rows = await db.execute(sql`select relname, relrowsecurity from pg_class where relname in ('volume_groups', 'stock_allocations', 'stock_movements', 'stock_reports', 'stock_report_lines', 'store_size_stock', 'product_styles', 'product_sizes')`);
    expect(rows.rows.filter((r) => !r.relrowsecurity)).toEqual([]);
    expect(rows.rows).toHaveLength(8);
  });

  it("shows a store its own ledger and log, and nothing of another store's", async () => {
    const a = await carrying("sg-rls-a");
    const b = await carrying("sg-rls-b");
    const ra = await report(a.store);
    const rb = await report(b.store);
    await db.insert(stockReportLines).values([
      { reportId: ra, storeId: a.store, productId: a.productId, onHand: 1 },
      { reportId: rb, storeId: b.store, productId: b.productId, onHand: 2 },
    ]);
    await db.insert(stockMovements).values([movement(a.store, a.productId, ra, 1), movement(b.store, b.productId, rb, 2)]);

    const [movements, reports, lines] = await withStore(a.store, [db.select().from(stockMovements), db.select().from(stockReports), db.select().from(stockReportLines)]);
    expect(movements.map((r) => r.storeId)).toEqual([a.store]);
    expect(reports.map((r) => r.storeId)).toEqual([a.store]);
    expect(lines.map((r) => r.storeId)).toEqual([a.store]);
  });

  it("refuses a store writing another store's movements, log or lines, and writes its own", async () => {
    const a = await carrying("sg-rls-wa");
    const b = await carrying("sg-rls-wb");
    const rb = await report(b.store);
    const refused = /row-level security|violates foreign key/;
    expect(await dbRefusal(withStore(a.store, [db.insert(stockMovements).values(movement(b.store, b.productId, rb))]))).toMatch(/row-level security/);
    expect(await dbRefusal(withStore(a.store, [db.insert(stockReports).values({ storeId: b.store, weekStart: "2026-11-02", fileName: "x.csv", submittedByName: "Jo" })]))).toMatch(/row-level security/);
    expect(await dbRefusal(withStore(a.store, [db.insert(stockReportLines).values({ reportId: rb, storeId: b.store, productId: b.productId, onHand: 1 })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(storeSizeStock).values({ storeId: b.store, productId: b.productId, sizeId: crypto.randomUUID(), quantity: 1 })]))).toMatch(refused);

    const ra = crypto.randomUUID();
    await withStore(a.store, [
      db.insert(stockReports).values({ id: ra, storeId: a.store, weekStart: "2026-11-02", fileName: "x.csv", submittedByName: "Jo" }),
      db.insert(stockReportLines).values({ reportId: ra, storeId: a.store, productId: a.productId, onHand: 3 }),
      db.insert(stockMovements).values(movement(a.store, a.productId, ra, 3)),
      db.update(stockReports).set({ state: "replaced" }).where(eq(stockReports.id, ra)),
    ]);
    expect((await db.select().from(stockReports).where(eq(stockReports.id, ra)))[0].state).toBe("replaced");
  });

  it("leaves another store's report alone when a store updates it, and lets no store delete a movement", async () => {
    const a = await carrying("sg-rls-ua");
    const b = await carrying("sg-rls-ub");
    const rb = await report(b.store);
    await withStore(a.store, [db.update(stockReports).set({ state: "replaced" }).where(eq(stockReports.id, rb))]);
    expect((await db.select().from(stockReports).where(eq(stockReports.id, rb)))[0].state).toBe("current");
    expect(await dbRefusal(withStore(a.store, [db.delete(stockMovements)]))).toMatch(/permission denied for table stock_movements/);
  });

  it("scopes styles and sizes to the store's catalog", async () => {
    const a = await carrying("sg-rls-ca");
    const b = await carrying("sg-rls-cb");
    await db.insert(productStyles).values([
      { catalogId: a.catalogId, name: "Mine" },
      { catalogId: b.catalogId, name: "Theirs" },
    ]);
    await db.insert(productSizes).values([
      { catalogId: a.catalogId, productId: a.productId, label: "30" },
      { catalogId: b.catalogId, productId: b.productId, label: "30" },
    ]);
    const [styles, sizes] = await withStore(a.store, [db.select().from(productStyles), db.select().from(productSizes)]);
    expect(styles.map((s) => s.catalogId)).toEqual([a.catalogId]);
    expect(sizes.map((s) => s.catalogId)).toEqual([a.catalogId]);
    expect(await dbRefusal(withStore(a.store, [db.insert(productStyles).values({ catalogId: b.catalogId, name: "Sneaky" })]))).toMatch(/row-level security/);
  });
});

describe("the stock.report data step", () => {
  it("gives the built-in Store Manager and Assistant Manager the switch and no one else", async () => {
    const store = await makeStore("sg-switch");
    await db.execute(sql`update role_definitions set switches = array_remove(switches, 'stock.report') where store_id = ${store}`);
    const statement = readFileSync(resolve("db/migrations/0028_stock_groups.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => s.includes('UPDATE "role_definitions"'));
    if (!statement) throw new Error("The data step is not where this test expects it");
    // Run for this store only: other stores' rows are not this test's to touch.
    const text = statement.replace(/^(--.*\n)+/, "").replace(/;$/, "");
    await db.execute(sql.raw(`${text} AND "store_id" = '${store}'`));
    const rows = await db.select({ builtin: roleDefinitions.builtin, switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
    const holders = rows.filter((r) => r.switches.includes("stock.report")).map((r) => r.builtin).sort();
    expect(holders).toEqual(["assistant_manager", "store_manager"]);
  });

  it("is already done for the stores the code seeds", async () => {
    const store = await makeStore("sg-seeded");
    const rows = await db.select({ builtin: roleDefinitions.builtin, switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
    expect(rows.filter((r) => r.switches.includes("stock.report")).map((r) => r.builtin).sort()).toEqual(["assistant_manager", "store_manager"]);
  });
});

describe("a size with stock history", () => {
  // Quantity must always equal the sum of movements, so a size the ledger names cannot be deleted (DECISIONS 12-01).
  async function withMovement(label: string) {
    const t = await carrying(label);
    const [size] = await db.insert(productSizes).values({ catalogId: t.catalogId, productId: t.productId, label: "30" }).returning({ id: productSizes.id });
    await db.insert(storeSizeStock).values({ storeId: t.store, productId: t.productId, sizeId: size.id, quantity: 5 });
    const reportId = await report(t.store);
    await db.insert(stockMovements).values({ ...movement(t.store, t.productId, reportId), sizeId: size.id });
    return { ...t, size, reportId };
  }
  const sizeRows = async (id: string) => (await db.select().from(productSizes).where(eq(productSizes.id, id))).length;

  it("cannot be deleted while a movement, a log line or a send names it", async () => {
    const t = await withMovement("sg-hist");
    expect(await dbRefusal(db.delete(productSizes).where(eq(productSizes.id, t.size.id)))).toMatch(/stock_movements_size_id_product_sizes_id_fk/);
    const lines = await carrying("sg-hist-line");
    const [lineSize] = await db.insert(productSizes).values({ catalogId: lines.catalogId, productId: lines.productId, label: "M" }).returning({ id: productSizes.id });
    await db.insert(stockReportLines).values({ reportId: await report(lines.store), storeId: lines.store, productId: lines.productId, sizeId: lineSize.id, onHand: 3 });
    expect(await dbRefusal(db.delete(productSizes).where(eq(productSizes.id, lineSize.id)))).toMatch(/stock_report_lines_size_id_product_sizes_id_fk/);
    const co = await makeCompany("sg-hist-alloc");
    const send = await carrying("sg-hist-alloc");
    const [sendSize] = await db.insert(productSizes).values({ catalogId: send.catalogId, productId: send.productId, label: "L" }).returning({ id: productSizes.id });
    await db.insert(stockAllocations).values({ companyId: co.id, catalogId: send.catalogId, productId: send.productId, sizeId: sendSize.id, targetKind: "all", targetName: "All stores", quantityPerStore: 2, storesReached: 1, storesSkipped: 0, requestId: crypto.randomUUID(), actorName: "Jo" });
    expect(await dbRefusal(db.delete(productSizes).where(eq(productSizes.id, sendSize.id)))).toMatch(/stock_allocations_size_id_product_sizes_id_fk/);
    expect(await sizeRows(t.size.id)).toBe(1);
  });

  it("goes with its colorway: the movements and the size go together", async () => {
    const t = await withMovement("sg-hist-product");
    await db.delete(products).where(eq(products.id, t.productId));
    expect(await sizeRows(t.size.id)).toBe(0);
    expect(await db.select().from(stockMovements).where(eq(stockMovements.sizeId, t.size.id))).toEqual([]);
  });

  it("stays when a store stops carrying the colorway, which takes only that store's rows", async () => {
    const t = await withMovement("sg-hist-stop");
    await db.delete(storeProducts).where(and(eq(storeProducts.storeId, t.store), eq(storeProducts.productId, t.productId)));
    expect(await sizeRows(t.size.id)).toBe(1);
    expect(await db.select().from(stockMovements).where(eq(stockMovements.sizeId, t.size.id))).toEqual([]);
    expect(await db.select().from(storeSizeStock).where(eq(storeSizeStock.sizeId, t.size.id))).toEqual([]);
  });

  it("still deletes (with its size stock) when nothing in the ledger names it", async () => {
    const t = await carrying("sg-hist-free");
    const [size] = await db.insert(productSizes).values({ catalogId: t.catalogId, productId: t.productId, label: "30" }).returning({ id: productSizes.id });
    await db.insert(storeSizeStock).values({ storeId: t.store, productId: t.productId, sizeId: size.id, quantity: 1 });
    await db.delete(productSizes).where(eq(productSizes.id, size.id));
    expect(await db.select().from(storeSizeStock).where(eq(storeSizeStock.sizeId, size.id))).toEqual([]);
  });
});

