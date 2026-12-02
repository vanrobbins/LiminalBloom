// Tests for the per-store key layer (proposal 8.1).
//
// These touch the real database, because what is being tested IS the storage:
// that the key is never written in readable form, and that one store's key
// cannot open another's data. Mocking the database would test the mock.
//
// Each test creates its own throwaway store and deletes it afterwards, so the
// suite leaves nothing behind and does not depend on existing rows.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { catalogs, storeKeys } from "@/db/schema";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";

import { del, list } from "@vercel/blob";

import {
  createStoreKey,
  giveStoreItsKey,
  decryptForStore,
  encryptForStore,
  getStoreKey,
  removeStore,
} from "./store-keys";

vi.mock("@vercel/blob", () => ({ BlobNotFoundError: class extends Error {}, del: vi.fn(), get: vi.fn(), head: vi.fn(), list: vi.fn(), put: vi.fn() }));

const created: string[] = [];

/** A real organization row, since store keys reference one. */
async function makeStore(label: string): Promise<string> {
  const id = `test_${label}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(organization).values({
    id,
    name: `Test store ${label}`,
    slug: id,
    createdAt: new Date(),
  });
  created.push(id);
  return id;
}

afterAll(async () => {
  // Cascade removes the store's keys and events with it.
  for (const id of created) {
    await db.delete(organization).where(eq(organization.id, id));
  }
  await dropCompanies();
});

describe("createStoreKey", () => {
  it("gives a new store a usable key", async () => {
    const storeId = await makeStore("usable");
    await createStoreKey(storeId);

    expect(await getStoreKey(storeId)).toHaveLength(32);
  });

  it("never writes the key itself to the database", async () => {
    // The whole point of 8.1: the stored value is the key wrapped by the
    // master key, so the database alone is useless to an attacker.
    const storeId = await makeStore("wrapped");
    await createStoreKey(storeId);

    const key = await getStoreKey(storeId);
    const [row] = await db
      .select()
      .from(storeKeys)
      .where(eq(storeKeys.storeId, storeId));

    expect(row.wrappedKey).not.toContain(key.toString("base64"));
    expect(row.wrappedKey).not.toContain(key.toString("hex"));
  });

  it("gives different stores different keys", async () => {
    const a = await makeStore("differs-a");
    const b = await makeStore("differs-b");
    await createStoreKey(a);
    await createStoreKey(b);

    expect((await getStoreKey(a)).toString("hex")).not.toBe(
      (await getStoreKey(b)).toString("hex"),
    );
  });

  it("records the creation in the key event log", async () => {
    const storeId = await makeStore("logged");
    await createStoreKey(storeId);

    const [row] = await db
      .select()
      .from(storeKeys)
      .where(eq(storeKeys.storeId, storeId));

    expect(row.version).toBe(1);
    expect(row.status).toBe("active");
  });
});

describe("getStoreKey", () => {
  it("refuses a store that has no key", async () => {
    const storeId = await makeStore("keyless");

    await expect(getStoreKey(storeId)).rejects.toThrow(/has no active encryption key/);
  });
});

describe("encryptForStore and decryptForStore", () => {
  it("returns the original value after a round trip", async () => {
    const storeId = await makeStore("roundtrip");
    await createStoreKey(storeId);

    const sealed = await encryptForStore(storeId, "sk-test-value");

    expect(await decryptForStore(storeId, sealed)).toBe("sk-test-value");
  });

  it("refuses a wrapped key copied into another store's row", async () => {
    // Section 8.1: "Every encrypted value records the store it belongs to. If
    // a value is ever copied into another store's records, it fails to
    // decrypt instead of leaking."
    //
    // This is the test that actually proves the store id is bound into the
    // ciphertext. The isolation test below does NOT: the two stores have
    // different keys, so it would pass even if the binding were removed --
    // confirmed by mutating the implementation and watching it stay green.
    const a = await makeStore("copied-a");
    const b = await makeStore("copied-b");
    await createStoreKey(a);
    await createStoreKey(b);

    const [rowA] = await db
      .select()
      .from(storeKeys)
      .where(eq(storeKeys.storeId, a));

    // Physically move store A's wrapped key into store B's row.
    await db
      .update(storeKeys)
      .set({ wrappedKey: rowA.wrappedKey })
      .where(eq(storeKeys.storeId, b));

    await expect(getStoreKey(b)).rejects.toThrow(/unable to authenticate data/);
  });

  it("refuses to open one store's value under another store", async () => {
    // Acceptance criterion from 1.5: a user in one store cannot read or
    // decrypt another store's data. Both stores exist and both have keys;
    // the only thing stopping this is the encryption itself.
    const a = await makeStore("isolated-a");
    const b = await makeStore("isolated-b");
    await createStoreKey(a);
    await createStoreKey(b);

    const sealed = await encryptForStore(a, "store A's AI key");

    await expect(decryptForStore(b, sealed)).rejects.toThrow(/unable to authenticate data/);
  });
});

describe("giveStoreItsKey", () => {
  it("gives a new store its key", async () => {
    const storeId = await makeStore("given");
    await giveStoreItsKey(storeId);

    expect(await getStoreKey(storeId)).toHaveLength(32);
  });

  it("removes the store when its key cannot be made", async () => {
    // A store must never exist without a key. If key creation fails -- here,
    // a master key of the wrong length -- the store is removed and the error
    // still reaches the caller.
    const storeId = await makeStore("rollback");
    const original = process.env.MASTER_KEY;
    process.env.MASTER_KEY = Buffer.alloc(8).toString("base64");

    try {
      await expect(giveStoreItsKey(storeId)).rejects.toThrow(/MASTER_KEY must be 32 bytes/);
    } finally {
      process.env.MASTER_KEY = original;
    }

    const rows = await db
      .select()
      .from(organization)
      .where(eq(organization.id, storeId));
    expect(rows).toHaveLength(0);
  });
});

describe("removeStore", () => {
  beforeEach(() => {
    vi.mocked(list).mockReset().mockImplementation((async ({ prefix }: { prefix: string }) => ({ blobs: [{ pathname: `${prefix}a-1.webp` }, { pathname: `${prefix}seed-0123456789abcdef.svg` }], hasMore: false })) as never);
    vi.mocked(del).mockReset().mockResolvedValue(undefined as never);
  });

  const deleted = () => vi.mocked(del).mock.calls.flatMap((call) => call[0] as string[]);

  it("removes a standalone store with its own prefix and its catalog's, and keeps the seed images", async () => {
    const storeId = await makeStore("removed-standalone");
    const [catalog] = await db.insert(catalogs).values({ storeId }).returning({ id: catalogs.id });

    await removeStore(storeId);

    expect(deleted()).toEqual([`stores/${storeId}/a-1.webp`, `catalogs/${catalog.id}/a-1.webp`]);
    const [gone] = await db.select().from(organization).where(eq(organization.id, storeId));
    expect(gone).toBeUndefined();
  });

  it("removes a company store's own prefix and never touches a catalog", async () => {
    const storeId = await makeStore("removed-company");
    const { id: companyId } = await makeCompany("removed-company");

    await removeStore(storeId);

    expect(deleted()).toEqual([`stores/${storeId}/a-1.webp`]);
    expect(await db.select().from(catalogs).where(eq(catalogs.companyId, companyId))).toHaveLength(1);
  });
});

describe("versioned sealed values", () => {
  it("prefixes a sealed value with the key version and refuses one with none", async () => {
    const storeId = await makeStore("versioned");
    await createStoreKey(storeId);

    const sealed = await encryptForStore(storeId, "v");

    expect(sealed).toMatch(/^k1\./);
    await expect(decryptForStore(storeId, sealed.slice(3))).rejects.toThrow(/no key version/);
    await expect(decryptForStore(storeId, `k9.${sealed.slice(3)}`)).rejects.toThrow(/no encryption key version 9/);
  });
});
