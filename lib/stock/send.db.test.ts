// Sending stock against the dev database (0.7.4 spec §8 Ledger + Scope): carriers only, same number or by volume, sizes,
// a request id sends once, the cache equals the ledger (also against a log racing a send), a regional manager reaches
// only their region, and the reads filter to it. Nothing is mocked.

import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyEvents, productCategories, productSizes, products, stockAllocations, stockMovements, storeProducts, storeProfiles, volumeGroups } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { catalogOf, dropStores } from "@/lib/products/test-stores";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

import { productStockByStore, sentHistory } from "./company-reads";
import { submitStockLog } from "./report";
import { sendStock } from "./send";
import type { SendActor } from "./send-target";
import { lastFullWeek } from "./week";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** A company: North (n1 High, n2 Low, n3 none, n4 Low) and South (s1 High). Plain product P is carried by n1, n2, s1; sized product Q (30, 32) by n1, n2. */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const north = await makeRegion(company.id, "North");
  const south = await makeRegion(company.id, "South");
  const [low, high] = (await db.insert(volumeGroups).values([{ companyId: company.id, name: "Low" }, { companyId: company.id, name: "High" }]).returning({ id: volumeGroups.id })).map((r) => r.id);
  const store = async (name: string, region: string, group: string | null) => {
    const s = (await makeCompanyStore(company.id, region, `${label}-${name}`)).store;
    if (group) await db.update(storeProfiles).set({ volumeGroupId: group }).where(eq(storeProfiles.storeId, s));
    return s;
  };
  const n1 = await store("n1", north, high);
  const n2 = await store("n2", north, low);
  const n3 = await store("n3", north, null);
  const n4 = await store("n4", north, low);
  const s1 = await store("s1", south, high);
  const catalogId = await catalogOf(n1);
  const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const make = async (name: string, carriers: string[]) => {
    const [p] = await db.insert(products).values({ catalogId, categoryId: category.id, name, color: "Navy" }).returning({ id: products.id });
    for (const s of carriers) await db.insert(storeProducts).values({ storeId: s, catalogId, productId: p.id });
    return p.id;
  };
  const P = await make("Plain pant", [n1, n2, s1]);
  const Q = await make("Sized pant", [n1, n2]);
  const [s30, s32] = (await db.insert(productSizes).values([{ catalogId, productId: Q, label: "30" }, { catalogId, productId: Q, label: "32" }]).returning({ id: productSizes.id })).map((r) => r.id);
  const rm = await makeBareAccount(`${label}-rm`);
  await assignCompanyRole(company.id, rm, "regional_manager", north);
  const ana: SendActor = { userId: owner, name: "Ana Owner", companyId: company.id, scope: "all" };
  const bo: SendActor = { userId: rm, name: "Bo Region", companyId: company.id, scope: "region" };
  return { company, north, south, low, high, n1, n2, n3, n4, s1, catalogId, P, Q, s30, s32, ana, bo, category: category.id };
}
type Co = Awaited<ReturnType<typeof setup>>;

const send = (c: Co, actor: SendActor, productId: string, target: object, amounts: object, requestId = randomUUID()) => sendStock(c.catalogId, actor, { productId, target, amounts, requestId });
const qty = async (store: string, productId: string) => (await db.select({ q: storeProducts.quantity }).from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId))))[0]?.q;
const rowCount = async (store: string, productId: string) => (await db.select().from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId)))).length;
const movements = (c: Co) => db.select().from(stockMovements).where(inArray(stockMovements.storeId, [c.n1, c.n2, c.n3, c.n4, c.s1]));
const allocations = (c: Co) => db.select().from(stockAllocations).where(eq(stockAllocations.companyId, c.company.id));

/** The cache equals the ledger for every carried row of the company's stores, and per size. */
async function expectLedgerMatchesCache(c: Co) {
  const ids = [c.n1, c.n2, c.n3, c.n4, c.s1];
  const bad = await db.execute(sql`
    select sp.store_id, sp.product_id from store_products sp
    where sp.store_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
      and sp.quantity is distinct from (select sum(delta)::int from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id)`);
  expect(bad.rows).toEqual([]);
  const badSize = await db.execute(sql`
    select s.size_id from store_size_stock s
    where s.store_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
      and s.quantity is distinct from (select sum(delta)::int from stock_movements m where m.store_id = s.store_id and m.size_id = s.size_id)`);
  expect(badSize.rows).toEqual([]);
}

describe("sending the same number", { timeout: 90_000 }, () => {
  it("reaches only stores that carry it, names the rest, writes a movement per store and one event, and leaves non-carriers without a row", async () => {
    const c = await setup("sd-same");
    expect(await send(c, c.ana, c.P, { kind: "store", storeId: c.n1 }, { mode: "same", each: 4 })).toMatchObject({ status: "sent", reached: 1, skipped: 0, units: 4 });
    const out = await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 5 });
    expect(out).toMatchObject({ status: "sent", reached: 3, skipped: 2, units: 15, replayed: false });
    expect(out.status === "sent" && out.skippedNames.sort()).toEqual([expect.stringContaining("n3"), expect.stringContaining("n4")]);
    expect([await qty(c.n1, c.P), await qty(c.n2, c.P), await qty(c.s1, c.P)]).toEqual([9, 5, 5]);
    for (const s of [c.n3, c.n4]) expect(await rowCount(s, c.P)).toBe(0);
    const moves = (await movements(c)).filter((m) => m.productId === c.P);
    expect(moves.filter((m) => m.storeId === c.n1).map((m) => [m.delta, m.quantityAfter, m.kind, m.actorName]).sort()).toEqual([[4, 4, "allocation", "Ana Owner"], [5, 9, "allocation", "Ana Owner"]]);
    expect(moves).toHaveLength(4);
    const [first, second] = (await allocations(c)).sort((a, b) => a.storesReached - b.storesReached);
    expect(first).toMatchObject({ targetKind: "store", targetName: expect.stringContaining("n1"), quantityPerStore: 4, byVolume: null, storesReached: 1, storesSkipped: 0 });
    expect(second).toMatchObject({ targetKind: "all", targetId: null, targetName: "All stores", quantityPerStore: 5, storesReached: 3, storesSkipped: 2, actorName: "Ana Owner" });
    const events = await db.select({ event: companyEvents.event, detail: companyEvents.detail }).from(companyEvents).where(eq(companyEvents.companyId, c.company.id));
    expect(events.filter((e) => e.event === "stock_sent")).toHaveLength(2);
    expect(events.find((e) => e.detail && (e.detail as { reached: number }).reached === 3)?.detail).toMatchObject({ product: "Plain pant · Navy", target: "All stores", reached: 3, skipped: 2 });
    await expectLedgerMatchesCache(c);
  });

  it("sends to a region, a volume group and a store; writes nothing when no store carries it", async () => {
    const c = await setup("sd-targets");
    expect(await send(c, c.ana, c.P, { kind: "region", regionId: c.south }, { mode: "same", each: 2 })).toMatchObject({ status: "sent", reached: 1 });
    expect(await send(c, c.ana, c.P, { kind: "volume", volumeGroupId: c.high }, { mode: "same", each: 1 })).toMatchObject({ status: "sent", reached: 2, skipped: 0 });
    expect(await send(c, c.ana, c.P, { kind: "volume", volumeGroupId: c.low }, { mode: "same", each: 1 })).toMatchObject({ status: "sent", reached: 1, skipped: 1 });
    expect([await qty(c.n1, c.P), await qty(c.n2, c.P), await qty(c.s1, c.P)]).toEqual([1, 1, 3]);
    const before = (await movements(c)).length;
    const none = await send(c, c.ana, c.P, { kind: "store", storeId: c.n3 }, { mode: "same", each: 3 });
    expect(none).toMatchObject({ status: "none-carry", skipped: 1 });
    expect((await movements(c)).length).toBe(before);
    expect(await rowCount(c.n3, c.P)).toBe(0);
    expect(await allocations(c)).toHaveLength(3);
    await expectLedgerMatchesCache(c);
  });

  it("sends once for one request id and returns the first send's numbers", async () => {
    const c = await setup("sd-replay");
    const requestId = randomUUID();
    const first = await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 6 }, requestId);
    const again = await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 6 }, requestId);
    expect(first).toMatchObject({ status: "sent", reached: 3, skipped: 2, units: 18, replayed: false });
    expect(again).toMatchObject({ status: "sent", reached: 3, skipped: 2, units: 18, replayed: true });
    expect((again as { allocationId: string }).allocationId).toBe((first as { allocationId: string }).allocationId);
    expect([await qty(c.n1, c.P), await qty(c.n2, c.P), await qty(c.s1, c.P)]).toEqual([6, 6, 6]);
    expect(await allocations(c)).toHaveLength(1);
    expect(await movements(c)).toHaveLength(3);
    await expectLedgerMatchesCache(c);
  });

  it("refuses bad input and writes nothing: no numbers, foreign sizes, another company's group, over 99,999", async () => {
    const c = await setup("sd-bad");
    const other = await setup("sd-bad-other");
    expect(await send(c, c.ana, c.P, { kind: "all" }, { mode: "volume", groups: { [c.high]: 0 } })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", sizes: { [c.s30]: 2 } })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, c.Q, { kind: "all" }, { mode: "same", each: 2 })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, c.Q, { kind: "all" }, { mode: "same", sizes: { [other.s30]: 2 } })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, c.P, { kind: "all" }, { mode: "volume", groups: { [other.high]: 4 } })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 0 })).toMatchObject({ status: "invalid" });
    expect(await send(c, c.ana, other.P, { kind: "all" }, { mode: "same", each: 1 })).toEqual({ status: "not-found" });
    expect(await send(c, c.ana, c.P, { kind: "store", storeId: other.n1 }, { mode: "same", each: 1 })).toEqual({ status: "invalid-target" });
    expect(await send(c, c.ana, c.P, { kind: "region", regionId: other.north }, { mode: "same", each: 1 })).toEqual({ status: "invalid-target" });
    expect(await send(c, c.ana, c.P, { kind: "volume", volumeGroupId: other.high }, { mode: "same", each: 1 })).toEqual({ status: "invalid-target" });
    await db.update(storeProducts).set({ quantity: 99_999 }).where(and(eq(storeProducts.storeId, c.n1), eq(storeProducts.productId, c.P)));
    expect(await send(c, c.ana, c.P, { kind: "store", storeId: c.n1 }, { mode: "same", each: 1 })).toMatchObject({ status: "invalid", message: expect.stringContaining("99,999") });
    expect(await allocations(c)).toHaveLength(0);
    expect(await movements(c)).toHaveLength(0);
    expect(await qty(c.n2, c.P)).toBeNull();
  });
});

describe("sending by volume", { timeout: 90_000 }, () => {
  it("gives each store its group's number; a 0 group is untouched and not skipped; no-group stores take the none number", async () => {
    const c = await setup("sd-vol");
    // n4 (Low, not carrying) must not be counted: Low is 0. n3 (no group, not carrying) is skipped: none is 3.
    const out = await send(c, c.ana, c.P, { kind: "all" }, { mode: "volume", groups: { [c.high]: 12, [c.low]: 0, none: 3 } });
    expect(out).toMatchObject({ status: "sent", reached: 2, skipped: 1, units: 24 });
    expect(out.status === "sent" && out.skippedNames).toEqual([expect.stringContaining("n3")]);
    expect([await qty(c.n1, c.P), await qty(c.n2, c.P), await qty(c.s1, c.P)]).toEqual([12, null, 12]);
    const [alloc] = await allocations(c);
    expect(alloc).toMatchObject({ quantityPerStore: null, byVolume: { [c.high]: 12, [c.low]: 0, none: 3 } });
    await expectLedgerMatchesCache(c);
    const low = await send(c, c.ana, c.P, { kind: "all" }, { mode: "volume", groups: { [c.low]: 7 } });
    expect(low).toMatchObject({ status: "sent", reached: 1, skipped: 1 });
    expect(await qty(c.n2, c.P)).toBe(7);
  });

  it("with sizes: a grid of groups by sizes updates each size and the colorway's sum", async () => {
    const c = await setup("sd-grid");
    const out = await send(c, c.ana, c.Q, { kind: "all" }, { mode: "volume", groupSizes: { [c.high]: { [c.s30]: 4, [c.s32]: 6 }, [c.low]: { [c.s32]: 2 } } });
    expect(out).toMatchObject({ status: "sent", reached: 2, skipped: 2, units: 12 });
    expect(await qty(c.n1, c.Q)).toBe(10);
    expect(await qty(c.n2, c.Q)).toBe(2);
    const sizeRows = await db.execute(sql`select store_id, size_id, quantity from store_size_stock where store_id in (${c.n1}, ${c.n2}) order by store_id, quantity`);
    expect(sizeRows.rows).toHaveLength(3);
    // Same for every store, per size, on top of what is there.
    await send(c, c.ana, c.Q, { kind: "store", storeId: c.n1 }, { mode: "same", sizes: { [c.s30]: 1, [c.s32]: 0 } });
    expect(await qty(c.n1, c.Q)).toBe(11);
    const moves = (await movements(c)).filter((m) => m.storeId === c.n1 && m.sizeId === c.s30).sort((a, b) => a.quantityAfter - b.quantityAfter);
    expect(moves.map((m) => [m.delta, m.quantityAfter])).toEqual([[4, 4], [1, 5]]);
    await expectLedgerMatchesCache(c);
  });

  it("a log racing a send leaves the cache equal to the ledger", async () => {
    const c = await setup("sd-race");
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    const submit = (n: number) => submitStockLog(c.n1, { userId: c.ana.userId, name: "Jo" }, { week, fileName: "log.csv", columns: { product: "Style", onHand: "On hand", sold: "Sold" }, skipped: 0, lines: [{ productId: c.P, sizeId: null, onHand: n, sold: 1 }] });
    for (let round = 0; round < 4; round++) {
      const [sent, logged] = await Promise.all([send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 3 }), submit(10 + round)]);
      expect(sent.status).toBe("sent");
      expect(logged.status).toBe("saved");
      await expectLedgerMatchesCache(c);
    }
  });
});

describe("scope", { timeout: 90_000 }, () => {
  it("a regional manager sends to a store in their region and to their region, and nowhere else", async () => {
    const c = await setup("sd-rm");
    expect(await send(c, c.bo, c.P, { kind: "store", storeId: c.n1 }, { mode: "same", each: 2 })).toMatchObject({ status: "sent", reached: 1 });
    expect(await send(c, c.bo, c.P, { kind: "region", regionId: c.north }, { mode: "same", each: 3 })).toMatchObject({ status: "sent", reached: 2 });
    expect([await qty(c.n1, c.P), await qty(c.n2, c.P), await qty(c.s1, c.P)]).toEqual([5, 3, null]);
    const before = (await movements(c)).length;
    const refused = [
      await send(c, c.bo, c.P, { kind: "store", storeId: c.s1 }, { mode: "same", each: 2 }),
      await send(c, c.bo, c.P, { kind: "region", regionId: c.south }, { mode: "same", each: 2 }),
      await send(c, c.bo, c.P, { kind: "all" }, { mode: "same", each: 2 }),
      await send(c, c.bo, c.P, { kind: "volume", volumeGroupId: c.high }, { mode: "same", each: 2 }),
      await send(c, c.bo, c.P, { kind: "climate", climate: "cold" }, { mode: "same", each: 2 }),
    ];
    for (const r of refused) expect(r).toMatchObject({ status: "refused" });
    expect(await qty(c.s1, c.P)).toBeNull();
    expect((await movements(c)).length).toBe(before);
    expect(await allocations(c)).toHaveLength(2);
  });

  it("a regional manager whose assignment is gone sends nothing", async () => {
    const c = await setup("sd-rm-none");
    await db.execute(sql`delete from role_assignments where company_id = ${c.company.id} and user_id = ${c.bo.userId}`);
    expect(await send(c, c.bo, c.P, { kind: "store", storeId: c.n1 }, { mode: "same", each: 2 })).toMatchObject({ status: "refused" });
    expect(await qty(c.n1, c.P)).toBeNull();
  });

  it("reads: the owner sees every carrying store, a regional manager only their region's; sends are filtered the same way", async () => {
    const c = await setup("sd-reads");
    await send(c, c.ana, c.P, { kind: "region", regionId: c.south }, { mode: "same", each: 8 });
    await send(c, c.ana, c.P, { kind: "all" }, { mode: "same", each: 5 });
    await send(c, c.bo, c.P, { kind: "store", storeId: c.n2 }, { mode: "same", each: 1 });
    const week = lastFullWeek(DEFAULT_TIMEZONE);
    await submitStockLog(c.n1, { userId: c.ana.userId, name: "Jo" }, { week, fileName: "log.csv", columns: { product: "Style", onHand: "On hand", sold: "Sold" }, skipped: 0, lines: [{ productId: c.P, sizeId: null, onHand: 20, sold: 7 }] });

    const all = await productStockByStore(c.catalogId, c.P, null);
    expect(all.stores.map((s) => [s.storeName.replace(/^.*-/, ""), s.regionName, s.onHand, s.soldLastWeek, s.loggedLastWeek])).toEqual([
      ["n1", "North", 20, 7, true],
      ["n2", "North", 6, null, false],
      ["s1", "South", 13, null, false],
    ]);
    expect(all.totals).toEqual({ onHand: 39, sold: 7, stores: 3, withoutLastWeek: 2 });
    const north = await productStockByStore(c.catalogId, c.P, c.north);
    expect(north.stores.map((s) => s.regionName)).toEqual(["North", "North"]);
    expect(north.totals).toMatchObject({ onHand: 26, stores: 2 });
    expect((await productStockByStore(c.catalogId, c.P, "")).stores).toEqual([]);

    const sized = await productStockByStore(c.catalogId, c.Q, null);
    expect(sized.stores.map((s) => s.onHand)).toEqual([null, null]);

    expect((await sentHistory(c.catalogId, c.P, null)).map((s) => [s.targetName, s.units])).toEqual([[expect.stringContaining("n2"), 1], ["All stores", 15], ["South", 8]]);
    const mine = await sentHistory(c.catalogId, c.P, c.north);
    expect(mine.map((s) => [s.targetName, s.units])).toEqual([[expect.stringContaining("n2"), 1], ["All stores", 10]]);
    expect(await sentHistory(c.catalogId, c.P, "")).toEqual([]);
  });
});
