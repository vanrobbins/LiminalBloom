// Migration 0032 against the dev database: the rules key rotation leans on (0.7.8 spec §3). One active key per store, one
// row per version, a retired key says when, the store role is kept out of both key tables, key_events is insert-only
// (but follows its store and keeps its rows when an actor's account goes). Postgres is the thing under test.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization, user } from "@/db/auth-schema";
import { keyEvents, storeKeys } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const key = (storeId: string, over: Partial<typeof storeKeys.$inferInsert> = {}) => ({ storeId, wrappedKey: "not-a-real-key", ...over });
const rowsOf = async (table: "store_keys" | "key_events", storeId: string) =>
  Number((await db.execute(sql`select count(*)::int as n from ${sql.identifier(table)} where store_id = ${storeId}`)).rows[0].n);

describe("store_keys", () => {
  it("refuses a second active key for a store, and allows one per store", async () => {
    const store = await makeStore("keys-one-active");
    await db.insert(storeKeys).values(key(store));
    expect(await dbRefusal(db.insert(storeKeys).values(key(store, { version: 2 })))).toMatch(/"store_keys_one_active"/);
    await db.insert(storeKeys).values(key(await makeStore("keys-one-active-other")));
  });

  it("refuses a repeated version, active or retired, and allows the same version in another store", async () => {
    const store = await makeStore("keys-version");
    await db.insert(storeKeys).values(key(store));
    const retired = { status: "retired" as const, retiredAt: new Date() };
    expect(await dbRefusal(db.insert(storeKeys).values(key(store, retired)))).toMatch(/"store_keys_store_version_unique"/);
    await db.insert(storeKeys).values(key(await makeStore("keys-version-other")));
  });

  it("lets the old key retire and a new version take over, in that order or in one batch", async () => {
    const store = await makeStore("keys-rotate");
    await db.insert(storeKeys).values(key(store));
    await db.batch([
      db.update(storeKeys).set({ status: "retired", retiredAt: new Date() }).where(eq(storeKeys.storeId, store)),
      db.insert(storeKeys).values(key(store, { version: 2 })),
    ]);
    const rows = await db.select({ version: storeKeys.version, status: storeKeys.status }).from(storeKeys).where(eq(storeKeys.storeId, store));
    expect(rows.sort((a, b) => a.version - b.version)).toEqual([{ version: 1, status: "retired" }, { version: 2, status: "active" }]);
  });

  it("needs retired_at exactly when the key is retired", async () => {
    const store = await makeStore("keys-retired-at");
    const check = /"store_keys_retired_at"/;
    expect(await dbRefusal(db.insert(storeKeys).values(key(store, { status: "retired" })))).toMatch(check);
    expect(await dbRefusal(db.insert(storeKeys).values(key(store, { retiredAt: new Date() })))).toMatch(check);
    await db.insert(storeKeys).values(key(store, { status: "retired", retiredAt: new Date() }));
  });
});

describe("the store role", () => {
  it.each(["store_keys", "key_events"] as const)("reads nothing from %s: no grant", async (name) => {
    const store = await makeStore(`keys-role-${name}`);
    expect(await dbRefusal(withStore(store, [db.execute(sql`select * from ${sql.identifier(name)}`)]))).toMatch(new RegExp(`permission denied for table ${name}`));
  });

  it("has row-level security on in both, so a later grant alone would still show nothing", async () => {
    const rows = await db.execute(sql`select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relname in ('store_keys', 'key_events')`);
    expect(rows.rows.map((r) => [r.relname, r.relrowsecurity]).sort()).toEqual([["key_events", true], ["store_keys", true]]);
  });
});

describe("key_events", () => {
  const event = (storeId: string, over: Partial<typeof keyEvents.$inferInsert> = {}) => ({ storeId, event: "created" as const, keyVersion: 1, ...over });
  const insertOnly = /key_events is insert-only/;

  it("takes new rows and refuses any update, including one that only clears the actor", async () => {
    const store = await makeStore("events-update");
    const { userId } = await makePerson(store, null);
    const [row] = await db.insert(keyEvents).values(event(store, { actorId: userId })).returning({ id: keyEvents.id });
    expect(await dbRefusal(db.update(keyEvents).set({ keyVersion: 9 }).where(eq(keyEvents.id, row.id)))).toMatch(insertOnly);
    expect(await dbRefusal(db.update(keyEvents).set({ actorId: null }).where(eq(keyEvents.id, row.id)))).toMatch(insertOnly);
  });

  it("refuses TRUNCATE (inside a batch that would fail anyway, so a missing trigger can't empty the table)", async () => {
    // If the trigger were gone the truncate would run, then the division fails and rolls it back: the message below would not match.
    expect(await dbRefusal(db.batch([db.execute(sql`truncate key_events`), db.execute(sql`select 1 / 0`)]))).toMatch(insertOnly);
  });

  it("keeps its rows, with the actor cleared, when the actor's account is deleted", async () => {
    const store = await makeStore("events-actor");
    const { userId } = await makePerson(store, null);
    await db.insert(keyEvents).values(event(store, { actorId: userId }));
    await db.delete(user).where(eq(user.id, userId));
    const rows = await db.select({ actorId: keyEvents.actorId }).from(keyEvents).where(eq(keyEvents.storeId, store));
    expect(rows).toEqual([{ actorId: null }]);
  });

  it("goes with its store: deleting the store removes its keys and events", async () => {
    const store = await makeStore("events-cascade");
    await db.insert(storeKeys).values(key(store));
    await db.insert(keyEvents).values([event(store), event(store, { event: "rotated", keyVersion: 2 })]);
    expect([await rowsOf("store_keys", store), await rowsOf("key_events", store)]).toEqual([1, 2]);
    await db.delete(organization).where(eq(organization.id, store));
    expect([await rowsOf("store_keys", store), await rowsOf("key_events", store)]).toEqual([0, 0]);
  });
});
