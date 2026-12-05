// The rekey against the dev database, limited to throwaway stores (the real rows are never touched).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { keyEvents, storeKeys } from "@/db/schema";
import { decrypt, encrypt, generateKey } from "@/lib/crypto";
import { dropStores, makeStore } from "@/lib/products/test-stores";

import { checkRekey, parseRekeyFile, rekeyStores } from "./rekey-store-keys-run";

afterAll(dropStores);

const LOST = generateKey();
const TO = generateKey();

describe("rekeyStores", () => {
  it("replaces keys the new master cannot open with one active key, logs it, then a second run does nothing", async () => {
    const a = await makeStore("rekey-a");
    const b = await makeStore("rekey-b");
    await db.insert(storeKeys).values([
      { storeId: a, wrappedKey: encrypt("raw-a1", LOST, a), version: 1, status: "retired", retiredAt: new Date() },
      { storeId: a, wrappedKey: encrypt("raw-a2", LOST, a), version: 2 },
    ]);
    // b has no key at all.

    expect(await checkRekey(TO, [a, b])).toEqual({ stores: 2, done: 0, todo: 2 });
    expect(await rekeyStores(TO, [a, b], [])).toEqual({ rekeyed: 2, alreadyNew: 0 });

    const rowsA = await db.select().from(storeKeys).where(eq(storeKeys.storeId, a));
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]).toMatchObject({ version: 3, status: "active" });
    expect(() => decrypt(rowsA[0].wrappedKey, TO, a)).not.toThrow();
    const eventsA = (await db.select().from(keyEvents).where(eq(keyEvents.storeId, a))).map((e) => `${e.event}:${e.keyVersion}`).sort();
    expect(eventsA).toEqual(["retired:2", "rotated:3"]);

    const rowsB = await db.select().from(storeKeys).where(eq(storeKeys.storeId, b));
    expect(rowsB).toEqual([expect.objectContaining({ version: 1, status: "active" })]);
    expect((await db.select().from(keyEvents).where(eq(keyEvents.storeId, b))).map((e) => e.event)).toEqual(["created"]);

    expect(await checkRekey(TO, [a, b])).toEqual({ stores: 2, done: 2, todo: 0 });
    expect(await rekeyStores(TO, [a, b], [])).toEqual({ rekeyed: 0, alreadyNew: 2 });
  });

  it("keeps an active key the new master opens and only drops the dead retired rows", async () => {
    const c = await makeStore("rekey-c");
    const good = encrypt("raw-c2", TO, c);
    await db.insert(storeKeys).values([
      { storeId: c, wrappedKey: encrypt("raw-c1", LOST, c), version: 1, status: "retired", retiredAt: new Date() },
      { storeId: c, wrappedKey: good, version: 2 },
    ]);
    expect(await rekeyStores(TO, [c], [])).toEqual({ rekeyed: 1, alreadyNew: 0 });
    expect(await db.select({ wrappedKey: storeKeys.wrappedKey, version: storeKeys.version }).from(storeKeys).where(eq(storeKeys.storeId, c))).toEqual([{ wrappedKey: good, version: 2 }]);
  });

  it("refuses when anything is sealed with store keys and changes nothing", async () => {
    const d = await makeStore("rekey-d");
    const wrapped = encrypt("raw-d", LOST, d);
    await db.insert(storeKeys).values({ storeId: d, wrappedKey: wrapped, version: 1 });
    await expect(rekeyStores(TO, [d], [{}])).rejects.toThrow(/SEALED_COLUMNS/);
    expect((await db.select().from(storeKeys).where(eq(storeKeys.storeId, d)))[0].wrappedKey).toBe(wrapped);
  });
});

describe("parseRekeyFile", () => {
  it("reads REKEY_TO and refuses a missing or wrong-length key", () => {
    const key = generateKey();
    expect(parseRekeyFile(`REKEY_TO=${key.toString("base64")}`)).toEqual({ to: key });
    expect(parseRekeyFile("")).toEqual({ error: ".keys.rekey has no REKEY_TO." });
    expect(parseRekeyFile("REKEY_TO=abc")).toHaveProperty("error");
  });
});
