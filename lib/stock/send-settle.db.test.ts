// Sending against the dev database, the two cases that cross other changes (0.7.4 S11): a sized send settles a colorway
// that held a number before it had sizes (colorway = sum of its sizes, a balancing movement keeps cache = ledger), and
// the company-side send record survives its stores stopping to carry the product (with its units).

import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productSizes, products, stockAllocations, stockMovements, storeProducts, storeProfiles, volumeGroups } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { catalogOf, dropStores } from "@/lib/products/test-stores";

import { sentHistory } from "./company-reads";
import { sendStock } from "./send";
import type { SendActor } from "./send-target";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const region = await makeRegion(company.id, "North");
  const a = (await makeCompanyStore(company.id, region, `${label}-a`)).store;
  const b = (await makeCompanyStore(company.id, region, `${label}-b`)).store;
  const catalogId = await catalogOf(a);
  const [category] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
  const [p] = await db.insert(products).values({ catalogId, categoryId: category.id, name: "Pleated", color: "Taupe" }).returning({ id: products.id });
  for (const s of [a, b]) await db.insert(storeProducts).values({ storeId: s, catalogId, productId: p.id });
  const [low, high] = (await db.insert(volumeGroups).values([{ companyId: company.id, name: "Low" }, { companyId: company.id, name: "High" }]).returning({ id: volumeGroups.id })).map((r) => r.id);
  await db.update(storeProfiles).set({ volumeGroupId: low }).where(eq(storeProfiles.storeId, a));
  await db.update(storeProfiles).set({ volumeGroupId: high }).where(eq(storeProfiles.storeId, b));
  const rm = await makeBareAccount(`${label}-rm`);
  await assignCompanyRole(company.id, rm, "regional_manager", region);
  const actor: SendActor = { userId: owner, name: "Ana Owner", companyId: company.id, scope: "all" };
  const rmActor: SendActor = { userId: rm, name: "Bo Region", companyId: company.id, scope: "region" };
  const send = (amounts: object, target: object = { kind: "all" }, requestId = randomUUID()) => sendStock(catalogId, actor, { productId: p.id, target, amounts, requestId });
  const stop = () => db.delete(storeProducts).where(inArray(storeProducts.storeId, [a, b]));
  return { a, b, low, high, region, company, catalogId, P: p.id, send, stop, actor, rmActor };
}

const qty = async (store: string, productId: string) => (await db.select({ q: storeProducts.quantity }).from(storeProducts).where(and(eq(storeProducts.storeId, store), eq(storeProducts.productId, productId))))[0]?.q;

describe("a send and a colorway that gained sizes", { timeout: 60_000 }, () => {
  it("sets the colorway to the sum of its sizes with a balancing movement, and keeps cache = ledger", async () => {
    const t = await setup("ss-settle");
    expect(await t.send({ mode: "same", each: 10 })).toMatchObject({ status: "sent", reached: 2, units: 20 });
    const sizes = (await db.insert(productSizes).values(["30", "32"].map((label) => ({ catalogId: t.catalogId, productId: t.P, label, sku: `S${label}-${randomUUID().slice(0, 6)}` }))).returning({ id: productSizes.id })).map((r) => r.id);

    const out = await t.send({ mode: "same", sizes: { [sizes[0]]: 4, [sizes[1]]: 6 } });
    expect(out).toMatchObject({ status: "sent", reached: 2, units: 20 });
    expect(await qty(t.a, t.P)).toBe(10);
    expect(await qty(t.b, t.P)).toBe(10);
    const balancing = (await db.select().from(stockMovements).where(and(eq(stockMovements.storeId, t.a), eq(stockMovements.productId, t.P)))).filter((m) => m.sizeId === null && m.delta < 0);
    expect(balancing.map((m) => [m.delta, m.quantityAfter])).toEqual([[-10, 10]]);
    const bad = await db.execute(sql`
      select sp.store_id from store_products sp where sp.store_id in (${t.a}, ${t.b}) and sp.quantity is distinct from (select sum(delta)::int from stock_movements m where m.store_id = sp.store_id and m.product_id = sp.product_id)`);
    expect(bad.rows).toEqual([]);
    // The send's units are what was sent, not the balancing movement; a replay reads the same.
    expect((await sentHistory(t.catalogId, t.P, null)).map((s) => s.units)).toEqual([20, 20]);
  });
});

const addSizes = async (t: Awaited<ReturnType<typeof setup>>) =>
  (await db.insert(productSizes).values(["30", "32"].map((label) => ({ catalogId: t.catalogId, productId: t.P, label, sku: `S${label}-${randomUUID().slice(0, 6)}` }))).returning({ id: productSizes.id })).map((r) => r.id);

describe("sent history units", { timeout: 60_000 }, () => {
  it("a volume send keeps its units when its stores stop carrying", async () => {
    const t = await setup("ss-volume");
    expect(await t.send({ mode: "volume", groups: { [t.low]: 3, [t.high]: 7 } })).toMatchObject({ status: "sent", units: 10 });
    expect((await sentHistory(t.catalogId, t.P, null)).map((r) => r.units)).toEqual([10]);
    await t.stop();
    const rows = await sentHistory(t.catalogId, t.P, null);
    expect(rows.map((r) => [r.units, r.storesReached])).toEqual([[10, 2]]);
    expect(rows[0].byVolume).toMatchObject({ units: 10 });
  });

  it("a regional manager still sees a send, and their own stores' units, after one store stopped; sends to everyone stay listed after all stopped", async () => {
    const t = await setup("ss-rm");
    await t.send({ mode: "same", each: 4 });
    await t.send({ mode: "volume", groups: { [t.low]: 2, [t.high]: 5 } });
    await db.delete(storeProducts).where(and(eq(storeProducts.storeId, t.a), eq(storeProducts.productId, t.P)));
    const some = await sentHistory(t.catalogId, t.P, t.region);
    expect(some.map((r) => [r.targetName, r.storesReached, r.units])).toEqual([["North", 1, 5], ["North", 1, 4]]);
    await t.stop();
    const none = await sentHistory(t.catalogId, t.P, t.region);
    expect(none.map((r) => [r.targetName, r.units])).toEqual([["North", 0], ["North", 0]]);
  });

  it("older rows count a plain send made before the sizes existed, and leave out only the balancing movement of a sized send", async () => {
    const t = await setup("ss-legacy");
    await t.send({ mode: "volume", groups: { [t.low]: 3, [t.high]: 7 } });
    const sizes = await addSizes(t);
    await t.send({ mode: "same", sizes: { [sizes[0]]: 4, [sizes[1]]: 6 } });
    // Rows from before the header kept its units read them from the movements.
    await db.update(stockAllocations).set({ byVolume: sql`by_volume - 'units'` }).where(eq(stockAllocations.companyId, t.company.id));
    expect((await sentHistory(t.catalogId, t.P, null)).map((r) => r.units)).toEqual([20, 10]);
  });

  it("a replay of a sized send returns the same units and writes no extra balancing movement", async () => {
    const t = await setup("ss-replay");
    await t.send({ mode: "same", each: 10 });
    const sizes = await addSizes(t);
    const requestId = randomUUID();
    const first = await t.send({ mode: "volume", groupSizes: { [t.low]: { [sizes[0]]: 1 }, [t.high]: { [sizes[1]]: 2 } } }, { kind: "all" }, requestId);
    const before = (await db.select().from(stockMovements).where(eq(stockMovements.productId, t.P))).length;
    const again = await t.send({ mode: "volume", groupSizes: { [t.low]: { [sizes[0]]: 1 }, [t.high]: { [sizes[1]]: 2 } } }, { kind: "all" }, requestId);
    expect(first).toMatchObject({ status: "sent", units: 3, replayed: false });
    expect(again).toMatchObject({ status: "sent", units: 3, replayed: true });
    expect((await db.select().from(stockMovements).where(eq(stockMovements.productId, t.P))).length).toBe(before);
    await db.update(stockAllocations).set({ byVolume: sql`by_volume - 'units'` }).where(eq(stockAllocations.companyId, t.company.id));
    expect(await t.send({ mode: "volume", groupSizes: { [t.low]: { [sizes[0]]: 1 }, [t.high]: { [sizes[1]]: 2 } } }, { kind: "all" }, requestId)).toMatchObject({ units: 3, replayed: true });
  });
});

describe("sent history after the stores stop carrying", { timeout: 60_000 }, () => {
  it("still lists the send with its units and reach for the company, however many stores stopped", async () => {
    const t = await setup("ss-history");
    await t.send({ mode: "same", each: 12 });
    await t.send({ mode: "same", each: 5 }, { kind: "store", storeId: t.a });
    await db.delete(storeProducts).where(inArray(storeProducts.storeId, [t.a, t.b]));
    const rows = await sentHistory(t.catalogId, t.P, null);
    expect(rows.map((r) => [r.targetName, r.storesReached, r.units])).toEqual([[expect.stringContaining("a"), 1, 5], ["All stores", 2, 24]]);
    // One store stopped, the other still carries it: units and reach don't shrink.
    const u = await setup("ss-history-2");
    await u.send({ mode: "same", each: 3 });
    await db.delete(storeProducts).where(and(eq(storeProducts.storeId, u.a), eq(storeProducts.productId, u.P)));
    expect((await sentHistory(u.catalogId, u.P, null)).map((r) => [r.storesReached, r.units])).toEqual([[2, 6]]);
  });
});
