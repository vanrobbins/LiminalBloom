// Migration 0034 against the dev database: key_events rows leave only with their store (0.7.8 review L3). A direct delete is
// refused for the owner and the store role; deleting the store still removes its events. Postgres is the thing under test.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { keyEvents } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(dropStores);

const event = (storeId: string) => ({ storeId, event: "created" as const, keyVersion: 1 });
const eventsOf = async (storeId: string) => (await db.select({ id: keyEvents.id }).from(keyEvents).where(eq(keyEvents.storeId, storeId))).length;

describe("key_events deletes", () => {
  it("refuses a direct DELETE on the owner connection while the store exists", async () => {
    const store = await makeStore("events-direct-delete");
    await db.insert(keyEvents).values(event(store));
    expect(await dbRefusal(db.delete(keyEvents).where(eq(keyEvents.storeId, store)))).toMatch(/key_events is insert-only \(DELETE refused\)/);
    expect(await eventsOf(store)).toBe(1);
  });

  it("refuses a direct DELETE as the store role", async () => {
    const store = await makeStore("events-role-delete");
    await db.insert(keyEvents).values(event(store));
    expect(await dbRefusal(withStore(store, [db.delete(keyEvents)]))).toMatch(/permission denied for table key_events/);
    expect(await eventsOf(store)).toBe(1);
  });

  it("still removes a store's events when the store is deleted", async () => {
    const store = await makeStore("events-store-delete");
    await db.insert(keyEvents).values([event(store), { ...event(store), event: "rotated", keyVersion: 2 }]);
    await db.delete(organization).where(eq(organization.id, store));
    expect(await eventsOf(store)).toBe(0);
  });
});
