// The rewrap against the dev database, limited to throwaway stores (the real rows are never touched).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { storeKeys } from "@/db/schema";
import { decrypt, encrypt, generateKey } from "@/lib/crypto";
import { dropStores, makeStore } from "@/lib/products/test-stores";

import { checkPasses, checkStoreKeys, nothingToRewrap, rewrapStoreKeys } from "./rewrap-store-keys-run";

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

  it("check counts which key opens each row and writes nothing; a swapped pair does not pass", async () => {
    const d = await makeStore("rewrap-d");
    const e = await makeStore("rewrap-e");
    const oldWrap = encrypt("raw-d", FROM, d);
    const newWrap = encrypt("raw-e", TO, e);
    await db.insert(storeKeys).values([
      { storeId: d, wrappedKey: oldWrap, version: 1 },
      { storeId: e, wrappedKey: newWrap, version: 1 },
    ]);
    const before = await checkStoreKeys(FROM, TO, TO, [d, e]);
    expect(before).toEqual({ total: 2, openTo: 1, openMaster: 1, onlyFrom: 1, neither: 0 });
    expect(checkPasses(before)).toBe(false);
    // Keys swapped in the file: the row the old key wraps reads as "new", and the new one as old-only. Neither all open.
    expect(checkPasses(await checkStoreKeys(TO, FROM, null, [d, e]))).toBe(false);
    expect((await db.select().from(storeKeys).where(eq(storeKeys.storeId, d)))[0].wrappedKey).toBe(oldWrap);
    await rewrapStoreKeys(FROM, TO, [d, e]);
    const after = await checkStoreKeys(FROM, TO, TO, [d, e]);
    expect(after).toEqual({ total: 2, openTo: 2, openMaster: 2, onlyFrom: 0, neither: 0 });
    expect(checkPasses(after)).toBe(true);
    // The running key is not the new one: not passing, even though REWRAP_TO opens everything.
    expect(checkPasses(await checkStoreKeys(FROM, TO, generateKey(), [d, e]))).toBe(false);
  });

  it("a swapped pair is refused as nothing to do before any move, and fails a check of a finished rewrap", async () => {
    const f = await makeStore("rewrap-f");
    const g = await makeStore("rewrap-g");
    await db.insert(storeKeys).values([
      { storeId: f, wrappedKey: encrypt("raw-f", FROM, f), version: 1 },
      { storeId: g, wrappedKey: encrypt("raw-g", FROM, g), version: 1 },
    ]);
    // Data still under the old key and the file swapped (FROM=new, TO=old): every row opens with "TO", none with "FROM".
    expect(nothingToRewrap(await checkStoreKeys(TO, FROM, null, [f, g]))).toBe(true);
    // The right pair has work to do.
    expect(nothingToRewrap(await checkStoreKeys(FROM, TO, null, [f, g]))).toBe(false);
    await rewrapStoreKeys(FROM, TO, [f, g]);
    // After the real rewrap, a swapped file would move the data back: it is not "nothing to do", so the fingerprint of TO is what
    // stops it (see fingerprintMatches); and checking with the swapped pair does not pass the expected-new-key test.
    const swapped = await checkStoreKeys(TO, FROM, null, [f, g]);
    expect(nothingToRewrap(swapped)).toBe(false);
    expect(swapped.openTo).toBe(0);
    expect(checkPasses(swapped)).toBe(false);
    expect(checkPasses(await checkStoreKeys(FROM, TO, null, [f, g]))).toBe(true);
  });
});
