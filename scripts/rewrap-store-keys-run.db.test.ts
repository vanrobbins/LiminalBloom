// The rewrap against the dev database, limited to throwaway stores (the real rows are never touched).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { storeKeys } from "@/db/schema";
import { decrypt, encrypt, generateKey } from "@/lib/crypto";
import { dropStores, makeStore } from "@/lib/products/test-stores";

import { rewrapStoreKeys } from "./rewrap-store-keys-run";

afterAll(dropStores);

const FROM = generateKey();
const TO = generateKey();

describe("rewrapStoreKeys", () => {
  it("rewraps active and retired rows, then a second run rewraps nothing", async () => {
    const a = await makeStore("rewrap-a");
    const b = await makeStore("rewrap-b");
    await db.insert(storeKeys).values([
      { storeId: a, wrappedKey: encrypt("raw-a1", FROM, a), version: 1, status: "retired", retiredAt: new Date() },
      { storeId: a, wrappedKey: encrypt("raw-a2", FROM, a), version: 2 },
      { storeId: b, wrappedKey: encrypt("raw-b1", FROM, b), version: 1 },
    ]);

    expect(await rewrapStoreKeys(FROM, TO, [a, b])).toEqual({ rewrapped: 3, alreadyNew: 0, failed: 0 });
    const rows = await db.select().from(storeKeys).where(eq(storeKeys.storeId, a));
    expect(rows.map((r) => decrypt(r.wrappedKey, TO, a)).sort()).toEqual(["raw-a1", "raw-a2"]);

    expect(await rewrapStoreKeys(FROM, TO, [a, b])).toEqual({ rewrapped: 0, alreadyNew: 3, failed: 0 });
  });

  it("counts a row neither key opens as failed and leaves it as it was", async () => {
    const c = await makeStore("rewrap-c");
    const wrapped = encrypt("raw-c", generateKey(), c);
    await db.insert(storeKeys).values({ storeId: c, wrappedKey: wrapped, version: 1 });
    expect(await rewrapStoreKeys(FROM, TO, [c])).toEqual({ rewrapped: 0, alreadyNew: 0, failed: 1 });
    expect((await db.select().from(storeKeys).where(eq(storeKeys.storeId, c)))[0].wrappedKey).toBe(wrapped);
  });
});
