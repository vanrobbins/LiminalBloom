// The weekly stock log against the dev database (0.7.4 spec §8 Ledger + RLS): from nothing, from a number, equal;
// the same week twice; a late log; sizes; the cache equals the ledger; status and version untouched; ids the
// browser sends are re-checked; one store cannot see or write another's log. Nothing is mocked.

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productSizes, products, stockMovements, stockReportLines, stockReports, storeProducts, storeSizeStock } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropCompanies, makeAccount } from "@/lib/companies/test-companies";
import { catalogOf, dropStores, makeStore } from "@/lib/products/test-stores";

import { stockHistory } from "./history";
import { stockLogLines, stockLogs, lastMapping, thisWeeksLog } from "./stock-logs";
import { movementText } from "./history-text";
import { submitStockLog, type StockActor } from "./report";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const W1 = "2026-11-09";
const W2 = "2026-11-16";
const W3 = "2026-11-23";
const columns = { product: "Style", onHand: "On hand", sold: "Sold" };

async function actorFor(label: string): Promise<StockActor> {
  return { userId: await makeAccount(label), name: "Jo" };
}

/** A store carrying `n` plain products and one with two sizes. */
async function shop(label: string, n = 2) {
  const store = await makeStore(label);
  const catalogId = await catalogOf(store);
  const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const make = async (name: string, carry = true) => {
    const [p] = await db.insert(products).values({ catalogId, categoryId: category.id, name, color: "Navy" }).returning({ id: products.id });
    if (carry) await db.insert(storeProducts).values({ storeId: store, catalogId, productId: p.id });
    return p.id;
  };
  const plain: string[] = [];
  for (let i = 0; i < n; i++) plain.push(await make(`Plain ${i}`));
  const sized = await make("Sized pant");
  const sizes = (await db.insert(productSizes).values([{ catalogId, productId: sized, label: "30", sku: `S30-${randomUUID().slice(0, 6)}` }, { catalogId, productId: sized, label: "32", sku: `S32-${randomUUID().slice(0, 6)}` }]).returning({ id: productSizes.id })).map((r) => r.id);
  return { store, catalogId, make, plain, sized, sizes, actor: await actorFor(`${label}-jo`) };
}
type Shop = Awaited<ReturnType<typeof shop>>;

const line = (productId: string, onHand: number | null, sold: number | null = null, sizeId: string | null = null) => ({ productId, sizeId, onHand, sold });
const log = (week: string, lines: ReturnType<typeof line>[], extra: object = {}) => ({ week, fileName: "log.csv", columns, skipped: 0, lines, ...extra });
const submit = (t: Shop, week: string, lines: ReturnType<typeof line>[]) => submitStockLog(t.store, t.actor, log(week, lines));

const quantityOf = async (store: string, productId: string) =>
  (await db.select({ q: storeProducts.quantity }).from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId))))[0].q;
const movesOf = (store: string, productId: string) =>
  db.select().from(stockMovements).where(and(eq(stockMovements.storeId, store), eq(stockMovements.productId, productId))).orderBy(stockMovements.createdAt, stockMovements.id);

/** The cache equals the ledger for every carried row of the store, and per size. */
async function expectLedgerMatchesCache(store: string) {
  const bad = await db.execute(sql`
    select sp.product_id from store_products sp
    where sp.store_id = ${store} and sp.quantity is distinct from (select sum(delta)::int from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id)`);
  expect(bad.rows).toEqual([]);
  const badSize = await db.execute(sql`
    select s.size_id from store_size_stock s
    where s.store_id = ${store} and s.quantity is distinct from (select sum(delta)::int from stock_movements m where m.store_id = s.store_id and m.size_id = s.size_id)`);
  expect(badSize.rows).toEqual([]);
}

describe("submitting a log", () => {
  it("sets on hand from nothing, from a number, and writes a delta 0 movement when equal", async () => {
    const t = await shop("sl-basic");
    const [a] = t.plain;
    const first = await submit(t, W1, [line(a, 10, 3)]);
    expect(first).toMatchObject({ status: "saved", lines: 1, products: 1, late: false, replaced: false });
    expect(await quantityOf(t.store, a)).toBe(10);
    await submit(t, W2, [line(a, 4, 6)]);
    await submit(t, W3, [line(a, 4, 0)]);
    expect(await quantityOf(t.store, a)).toBe(4);
    const moves = await movesOf(t.store, a);
    expect(moves.map((m) => [m.delta, m.quantityAfter, m.kind, m.actorName])).toEqual([[10, 10, "report", "Jo"], [-6, 4, "report", "Jo"], [0, 4, "report", "Jo"]]);
    await expectLedgerMatchesCache(t.store);
  });

  it("replaces the same week: the first becomes replaced and the numbers come from the second", async () => {
    const t = await shop("sl-twice");
    const [a] = t.plain;
    const first = await submit(t, W1, [line(a, 10, 1)]);
    const second = await submit(t, W1, [line(a, 7, 2)]);
    expect(second).toMatchObject({ status: "saved", replaced: true });
    const reports = await db.select().from(stockReports).where(eq(stockReports.storeId, t.store));
    expect(reports.filter((r) => r.state === "current").map((r) => r.id)).toEqual([(second as { reportId: string }).reportId]);
    expect(reports.find((r) => r.id === (first as { reportId: string }).reportId)?.state).toBe("replaced");
    expect(await quantityOf(t.store, a)).toBe(7);
    await expectLedgerMatchesCache(t.store);
    const logs = await stockLogs(t.store);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ onHand: 7, sold: 2, products: 1 });
    expect(logs[0].replaced.map((r) => r.onHand)).toEqual([10]);
  });

  it("records only the sold of a late log for an earlier week and leaves on hand", async () => {
    const t = await shop("sl-late");
    const [a] = t.plain;
    await submit(t, W3, [line(a, 5, 2)]);
    const late = await submit(t, W1, [line(a, 99, 7)]);
    expect(late).toMatchObject({ status: "saved", late: true, products: 0 });
    expect(await quantityOf(t.store, a)).toBe(5);
    expect(await movesOf(t.store, a)).toHaveLength(1);
    const lines = await db.select().from(stockReportLines).where(and(eq(stockReportLines.storeId, t.store), eq(stockReportLines.productId, a)));
    expect(lines.map((l) => [l.onHand, l.sold]).sort()).toEqual([[5, 2], [99, 7]]);
    await expectLedgerMatchesCache(t.store);
  });

  it("leaves products the file doesn't mention, and a sold-only line, unchanged", async () => {
    const t = await shop("sl-others");
    const [a, b] = t.plain;
    await submit(t, W1, [line(a, 3), line(b, 8)]);
    await submit(t, W2, [line(a, 5), line(b, null, 4)]);
    expect(await quantityOf(t.store, a)).toBe(5);
    expect(await quantityOf(t.store, b)).toBe(8);
    expect(await quantityOf(t.store, t.sized)).toBeNull();
    expect(await movesOf(t.store, b)).toHaveLength(1);
    await expectLedgerMatchesCache(t.store);
  });

  it("sets each size and the colorway to their sum, with a movement per size", async () => {
    const t = await shop("sl-sizes");
    const [s30, s32] = t.sizes;
    await submit(t, W1, [line(t.sized, 4, 1, s30), line(t.sized, 6, 0, s32)]);
    expect(await quantityOf(t.store, t.sized)).toBe(10);
    await submit(t, W2, [line(t.sized, 9, 2, s30)]);
    const stock = await db.select().from(storeSizeStock).where(eq(storeSizeStock.storeId, t.store));
    expect(Object.fromEntries(stock.map((r) => [r.sizeId, r.quantity]))).toEqual({ [s30]: 9, [s32]: 6 });
    expect(await quantityOf(t.store, t.sized)).toBe(15);
    const moves = await movesOf(t.store, t.sized);
    expect(moves.reduce((sum, m) => sum + m.delta, 0)).toBe(15);
    expect(moves.map((m) => m.sizeId).sort()).toEqual([s30, s30, s32].sort());
    await expectLedgerMatchesCache(t.store);
  });

  it("settles a colorway that held a number before it had sizes: the newest log makes it the sum of its sizes, with a balancing movement", async () => {
    const t = await shop("sl-settle");
    const trouser = await t.make("Pleated trouser");
    expect(await submit(t, W1, [line(trouser, 10)])).toMatchObject({ status: "saved" });
    const four = (await db.insert(productSizes).values(["30", "32", "34", "36"].map((label) => ({ catalogId: t.catalogId, productId: trouser, label, sku: `T${label}-${randomUUID().slice(0, 6)}` }))).returning({ id: productSizes.id })).map((r) => r.id);

    await submit(t, W2, [line(trouser, 4, null, four[0]), line(trouser, 0, null, four[1]), line(trouser, 6, null, four[2]), line(trouser, 4, null, four[3])]);
    expect(await quantityOf(t.store, trouser)).toBe(14);
    const moves = await movesOf(t.store, trouser);
    const balancing = moves.filter((m) => m.sizeId === null && m.reportId !== moves[0].reportId);
    expect(balancing.map((m) => [m.delta, m.quantityAfter])).toEqual([[-10, 14]]);
    expect(moves.reduce((sum, m) => sum + m.delta, 0)).toBe(14);
    await expectLedgerMatchesCache(t.store);

    // A later log of one size leaves the others' numbers in the sum.
    await submit(t, W3, [line(trouser, 5, null, four[0])]);
    expect(await quantityOf(t.store, trouser)).toBe(15);
    await expectLedgerMatchesCache(t.store);
    // A late log (earlier week) changes nothing.
    await submit(t, "2026-11-02", [line(trouser, 99, null, four[0])]);
    expect(await quantityOf(t.store, trouser)).toBe(15);
    await expectLedgerMatchesCache(t.store);
  });

  it("never touches status or version", async () => {
    const t = await shop("sl-version");
    const [a] = t.plain;
    const before = (await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, t.store), eq(storeProducts.productId, a))))[0];
    await submit(t, W1, [line(a, 2)]);
    const after = (await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, t.store), eq(storeProducts.productId, a))))[0];
    expect([after.status, after.version]).toEqual([before.status, before.version]);
  });

  it("refuses a product the store doesn't carry, one from another catalog, and bad sizes", async () => {
    const t = await shop("sl-trust");
    const other = await shop("sl-trust-other");
    const uncarried = await t.make("Not carried", false);
    expect(await submit(t, W1, [line(uncarried, 1)])).toMatchObject({ status: "invalid" });
    expect(await submit(t, W1, [line(other.plain[0], 1)])).toMatchObject({ status: "invalid" });
    expect(await submit(t, W1, [line(t.sized, 1)])).toMatchObject({ status: "invalid" });
    expect(await submit(t, W1, [line(t.plain[0], 1, null, t.sizes[0])])).toMatchObject({ status: "invalid" });
    expect(await submit(t, W1, [line(t.sized, 1, null, other.sizes[0])])).toMatchObject({ status: "invalid" });
    expect(await submit(t, W1, [line(t.plain[0], 1), line(t.plain[0], 2)])).toMatchObject({ status: "invalid" });
    expect(await db.select().from(stockReports).where(eq(stockReports.storeId, t.store))).toEqual([]);
    expect(await quantityOf(other.store, other.plain[0])).toBeNull();
  });

  it("refuses a future week, a non-Monday and a malformed payload", async () => {
    const t = await shop("sl-week");
    const [a] = t.plain;
    expect(await submit(t, "2030-01-07", [line(a, 1)])).toMatchObject({ status: "invalid" });
    expect(await submit(t, "2026-11-10", [line(a, 1)])).toMatchObject({ status: "invalid" });
    expect(await submitStockLog(t.store, t.actor, log(W1, []))).toMatchObject({ status: "invalid" });
    expect(await submitStockLog(t.store, t.actor, log(W1, [line(a, 100000)]))).toMatchObject({ status: "invalid" });
    expect(await submitStockLog(t.store, t.actor, log(W1, [line(a, null, null)]))).toMatchObject({ status: "invalid" });
  });

  it("reads back history, lines, the saved mapping and this week's card", async () => {
    const t = await shop("sl-reads");
    const [a] = t.plain;
    await submit(t, W1, [line(a, 6, 4)]);
    const { rows, hasMore } = await stockHistory(t.store, a);
    expect(hasMore).toBe(false);
    expect(movementText(rows[0], "America/New_York")).toBe("Weekly log, week of Nov 9: 6 on hand, 4 sold · Jo");
    const [entry] = await stockLogs(t.store);
    expect((await stockLogLines(t.store, entry.id)).lines).toMatchObject([{ name: "Plain 0", onHand: 6, sold: 4 }]);
    expect((await stockLogLines(t.store, entry.id, { query: "zzz" })).lines).toEqual([]);
    expect(await lastMapping(t.store)).toEqual(columns);
    expect((await thisWeeksLog(t.store, "America/New_York", new Date("2026-12-01T15:00:00Z"))).sent).toBeNull();
  });
});

describe("row-level security", () => {
  it("keeps store A from reading or writing store B's reports, lines and movements", async () => {
    const a = await shop("sl-rls-a");
    const b = await shop("sl-rls-b");
    await submit(a, W1, [line(a.plain[0], 3, 1)]);
    const [reports, lines, moves] = await withStore(b.store, [
      db.select().from(stockReports),
      db.select().from(stockReportLines),
      db.select().from(stockMovements),
    ] as const);
    expect([reports.length, lines.length, moves.length]).toEqual([0, 0, 0]);
    const [report] = await db.select().from(stockReports).where(eq(stockReports.storeId, a.store));
    expect(await dbRefusal(withStore(b.store, [db.insert(stockReports).values({ storeId: a.store, weekStart: W2, fileName: "x.csv", submittedByName: "Jo" })] as const))).toMatch(/row-level security/);
    expect(await dbRefusal(withStore(b.store, [db.insert(stockMovements).values({ storeId: a.store, productId: a.plain[0], kind: "report", delta: 1, quantityAfter: 1, reportId: report.id, actorName: "Jo" })] as const))).toMatch(/row-level security/);
    expect(await dbRefusal(withStore(b.store, [db.insert(stockReportLines).values({ reportId: report.id, storeId: a.store, productId: a.plain[0], onHand: 1 })] as const))).toMatch(/row-level security/);
    // A line for a product B doesn't carry, even under B's own store id, is refused by the key.
    expect(await dbRefusal(withStore(b.store, [db.insert(stockReportLines).values({ reportId: report.id, storeId: b.store, productId: a.plain[0], onHand: 1 })] as const))).toMatch(/foreign key|violates/);
  });
});
