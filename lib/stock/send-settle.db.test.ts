// Sending against the dev database, the two cases that cross other changes (0.7.4 S11): a sized send settles a colorway
// that held a number before it had sizes (colorway = sum of its sizes, a balancing movement keeps cache = ledger), and
// the company-side send record survives its stores stopping to carry the product (with its units).

import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productCategories, productSizes, products, stockMovements, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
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
  const actor: SendActor = { userId: owner, name: "Ana Owner", companyId: company.id, scope: "all" };
  const send = (amounts: object, target: object = { kind: "all" }) => sendStock(catalogId, actor, { productId: p.id, target, amounts, requestId: randomUUID() });
  return { a, b, catalogId, P: p.id, send };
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
