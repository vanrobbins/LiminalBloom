// Migration 0031 against the dev database: products.price_cents (0.7.7 spec §3). Nullable, the range check
// (1 to 9,999,999 cents), and the existing row-level security covering the column. Postgres is the thing under test.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { products } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

afterAll(dropStores);

const priceOf = async (id: string) => (await db.select({ p: products.priceCents }).from(products).where(eq(products.id, id)))[0].p;
const setPrice = (id: string, priceCents: number | null) => db.update(products).set({ priceCents }).where(eq(products.id, id));

describe("products.price_cents", () => {
  it("is null for a product with no price", async () => {
    const f = await seedStoreFixtures(await makeStore("price-null"));
    expect(await priceOf(f.productId)).toBeNull();
  });

  it("accepts null, 1 and 9,999,999", async () => {
    const f = await seedStoreFixtures(await makeStore("price-ok"));
    for (const cents of [1, 9_999_999, null]) {
      await setPrice(f.productId, cents);
      expect(await priceOf(f.productId)).toBe(cents);
    }
  });

  it("refuses 0, -1 and 10,000,000", async () => {
    const f = await seedStoreFixtures(await makeStore("price-bad"));
    for (const cents of [0, -1, 10_000_000]) {
      expect(await dbRefusal(setPrice(f.productId, cents))).toMatch(/"products_price_cents_range"/);
    }
  });

  it("is not readable from another catalog", async () => {
    const a = await seedStoreFixtures(await makeStore("price-rls-a"));
    const other = await makeStore("price-rls-b");
    await setPrice(a.productId, 4850);
    const [rows] = await withStore(other, [db.select({ p: products.priceCents }).from(products).where(eq(products.id, a.productId))] as const);
    expect(rows).toEqual([]);
  });
});
