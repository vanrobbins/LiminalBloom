// The re-seal sweep (0.7.8 spec 5.2 step 3) with a fake registry: organization.name stands in for a sealed column, so no table is added.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { keyEvents, storeKeys } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { encrypt } from "@/lib/crypto";
import { dropStores, makeStore } from "@/lib/products/test-stores";

// The hook lets a test write to the row between the sweep's read and its write-back, like a concurrent writer.
const between = vi.hoisted(() => ({ run: null as null | (() => PromiseLike<unknown>) }));
vi.mock("@/lib/store-keys", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/store-keys")>();
  return {
    ...real,
    encryptForStore: async (storeId: string, text: string) => {
      const hook = between.run;
      between.run = null;
      await hook?.();
      return real.encryptForStore(storeId, text);
    },
  };
});

import { createStoreKey, decryptForStore, encryptForStore, getStoreKey } from "@/lib/store-keys";

import { rotateStoreKey } from "./rotate";
import { sweepStore, type SealedColumn } from "./sealed";
import { formatSealed } from "./seal-format";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const registry: SealedColumn[] = [{ table: organization, id: organization.id, column: organization.name, field: "name", storeId: organization.id }];
const put = (store: string, name: string) => db.update(organization).set({ name }).where(eq(organization.id, store));
const valueOf = async (store: string) => (await db.select({ name: organization.name }).from(organization).where(eq(organization.id, store)))[0].name;
const retiredVersions = async (store: string) => (await db.select().from(keyEvents).where(eq(keyEvents.storeId, store))).filter((e) => e.event === "retired").map((e) => e.keyVersion).sort();
const retiredEvents = async (store: string) => (await db.select().from(keyEvents).where(eq(keyEvents.storeId, store))).filter((e) => e.event === "retired").length;

async function rotated(label: string) {
  const store = await makeStore(label);
  await createStoreKey(store);
  const person = await makePerson(store, null);
  await put(store, await encryptForStore(store, "secret"));
  await rotateStoreKey(store, { userId: person.userId, name: "Jo" }, 1);
  return store;
}

describe("sweepStore", () => {
  it("re-seals a value under the new key, and logs retired once nothing is left on the old one", async () => {
    const store = await rotated("sweep-basic");
    expect(await sweepStore(store, 2, registry)).toEqual({ resealed: 1, left: 0 });
    const now = await valueOf(store);
    expect(now.startsWith("k2.")).toBe(true);
    expect(await decryptForStore(store, now)).toBe("secret");
    // Written once by the rotation's own (empty registry) sweep; a second sweep adds none.
    expect(await retiredEvents(store)).toBe(1);
  });

  it("contains a value that won't decrypt: counted as left, no throw, nothing retired by it", async () => {
    const store = await rotated("sweep-corrupt");
    await put(store, "k1.not-a-real-value");
    const before = await retiredEvents(store);
    expect(await sweepStore(store, 2, registry)).toEqual({ resealed: 0, left: 1 });
    expect(await retiredEvents(store)).toBe(before);
  });

  it("logs retired for every version that dropped to zero, not only the previous one", async () => {
    const store = await makeStore("sweep-skipped");
    const keyRow = (version: number, status: "active" | "retired") => ({ storeId: store, wrappedKey: "x", version, status, retiredAt: status === "retired" ? new Date() : null });
    await db.insert(storeKeys).values([keyRow(1, "retired"), keyRow(2, "retired"), keyRow(3, "active")]);
    await put(store, "k2.not-a-real-value");
    expect(await sweepStore(store, 3, registry)).toEqual({ resealed: 0, left: 1 });
    expect(await retiredVersions(store)).toEqual([1]);
    await put(store, "k3.already-on-new");
    expect(await sweepStore(store, 3, registry)).toEqual({ resealed: 0, left: 0 });
    expect(await retiredVersions(store)).toEqual([1, 2]);
  });

  it("skips a value that changed meanwhile (compare-and-swap); written under the new key, nothing is left on the old one", async () => {
    const store = await rotated("sweep-cas");
    let written = "";
    between.run = async () => {
      written = await encryptForStore(store, "written meanwhile");
      await put(store, written);
    };
    expect(await sweepStore(store, 2, registry)).toEqual({ resealed: 0, left: 0 });
    expect(await valueOf(store)).toBe(written);
  });

  it("logs no retired event while a value is still on the old version", async () => {
    const store = await rotated("sweep-left");
    // The value changes meanwhile to another one still under version 1 (made by hand: the app seals under the active key only).
    const key1 = await getStoreKey(store, 1);
    between.run = () => put(store, formatSealed(1, encrypt("other", key1, store)));
    const before = await retiredEvents(store);
    expect(await sweepStore(store, 2, registry)).toEqual({ resealed: 0, left: 1 });
    expect(await retiredEvents(store)).toBe(before);
  });
});
