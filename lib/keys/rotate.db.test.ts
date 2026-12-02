// Rotation against the dev database (0.7.8 spec 5.2, 8): the batch, the guard, the race, and that nothing logged holds key material.

import { asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { accessEvents, keyEvents, storeKeys } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey, decryptForStore, encryptForStore, getStoreKey } from "@/lib/store-keys";

import { rotateStoreKey } from "./rotate";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const keysOf = (storeId: string) => db.select().from(storeKeys).where(eq(storeKeys.storeId, storeId)).orderBy(asc(storeKeys.version));
const eventsOf = async (storeId: string) => (await db.select().from(keyEvents).where(eq(keyEvents.storeId, storeId))).map((e) => `${e.event}${e.keyVersion}`);

async function keyedStore(label: string) {
  const store = await makeStore(label);
  await createStoreKey(store);
  const person = await makePerson(store, null);
  return { store, actor: { userId: person.userId, name: "Jo" } };
}

describe("rotateStoreKey", () => {
  it("makes version 2 active, retires version 1, and logs rotated, retired and the access event", async () => {
    const { store, actor } = await keyedStore("rot-basic");
    expect(await rotateStoreKey(store, actor, 1)).toEqual({ ok: true, version: 2 });

    const rows = await keysOf(store);
    expect(rows.map((r) => [r.version, r.status])).toEqual([[1, "retired"], [2, "active"]]);
    expect(rows[0].retiredAt).not.toBeNull();
    expect(await getStoreKey(store)).toHaveLength(32);
    expect((await eventsOf(store)).sort()).toEqual(["created1", "retired1", "rotated2"]);

    const [log] = await db.select().from(accessEvents).where(eq(accessEvents.storeId, store));
    expect(log).toMatchObject({ event: "store_key_rotated", actorId: actor.userId, actorName: "Jo", detail: { version: 2 } });
    // Nothing logged holds key material: the only detail key is the version.
    expect(Object.keys(log.detail)).toEqual(["version"]);
  });

  it("keeps a value sealed under version 1 readable after the rotation, and seals new ones under version 2", async () => {
    const { store, actor } = await keyedStore("rot-old-value");
    const old = await encryptForStore(store, "old secret");
    expect(old.startsWith("k1.")).toBe(true);
    await rotateStoreKey(store, actor, 1);
    expect(await decryptForStore(store, old)).toBe("old secret");
    const fresh = await encryptForStore(store, "new secret");
    expect(fresh.startsWith("k2.")).toBe(true);
    expect(await decryptForStore(store, fresh)).toBe("new secret");
  });

  it("refuses a stale expected version and changes nothing", async () => {
    const { store, actor } = await keyedStore("rot-stale");
    await rotateStoreKey(store, actor, 1);
    expect(await rotateStoreKey(store, actor, 1)).toEqual({ ok: false, reason: "stale" });
    expect((await keysOf(store)).map((r) => r.version)).toEqual([1, 2]);
  });

  it("reports a store with no key as missing instead of throwing", async () => {
    const store = await makeStore("rot-none");
    const person = await makePerson(store, null);
    expect(await rotateStoreKey(store, { userId: person.userId, name: "Jo" }, 1)).toEqual({ ok: false, reason: "missing" });
  });

  it("lets exactly one of two racing rotations win; the other is stale and one key stays active", async () => {
    const { store, actor } = await keyedStore("rot-race");
    const results = await Promise.all([rotateStoreKey(store, actor, 1), rotateStoreKey(store, actor, 1)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "stale" }]);
    const rows = await keysOf(store);
    expect(rows.map((r) => [r.version, r.status])).toEqual([[1, "retired"], [2, "active"]]);
    expect(await db.select().from(accessEvents).where(eq(accessEvents.storeId, store))).toHaveLength(1);
  });

  it("retires only the active key: an earlier retired version keeps its retired time", async () => {
    const { store, actor } = await keyedStore("rot-guard");
    await rotateStoreKey(store, actor, 1);
    const [first] = await keysOf(store);
    await new Promise((r) => setTimeout(r, 20));
    await rotateStoreKey(store, actor, 2);
    const rows = await keysOf(store);
    expect(rows.map((r) => r.status)).toEqual(["retired", "retired", "active"]);
    expect(rows[0].retiredAt?.getTime()).toBe(first.retiredAt?.getTime());
  });
});
