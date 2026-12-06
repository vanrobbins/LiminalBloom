// The real rotateStoreKeyAction with the real current-member and resolveAccess against the dev database: only Better Auth's
// session is stood in for, so who may rotate is decided by a real role's switches.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { db } from "@/db";
import { accessEvents, storeKeys } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { rotateStoreKeyAction } from "./key-actions";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const versions = async (storeId: string) => (await db.select({ version: storeKeys.version }).from(storeKeys).where(eq(storeKeys.storeId, storeId))).map((r) => r.version).sort();

describe("rotateStoreKeyAction", () => {
  let store: string;
  let other: string;
  let roles: StoreRoles;

  beforeEach(async () => {
    ({ store, roles } = await makeStoreWithRoles("key-action"));
    other = await makeStore("key-action-other");
    await createStoreKey(store);
    await createStoreKey(other);
  });

  async function signInAs(role: keyof StoreRoles | null) {
    const { userId } = await makePerson(store, role ? roles[role] : null);
    mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Van", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { activeStoreId: store, activeOrganizationId: null } });
    return userId;
  }

  it("rotates the active store's key for a Store Manager, and logs it under their name", async () => {
    const userId = await signInAs("store_manager");
    expect(await rotateStoreKeyAction(1)).toEqual({ status: "saved", message: "Key rotated" });
    expect(await versions(store)).toEqual([1, 2]);
    const [log] = await db.select().from(accessEvents).where(eq(accessEvents.storeId, store));
    expect(log).toMatchObject({ event: "store_key_rotated", actorId: userId, actorName: "Van" });
  });

  it("only ever touches the session's store", async () => {
    await signInAs("store_manager");
    await rotateStoreKeyAction(1);
    expect(await versions(other)).toEqual([1]);
  });

  it.each(["assistant_manager", "vm_manager", "vm_worker", "sales_associate", null] as const)("refuses a member whose role is %s, in words, and changes nothing", async (role) => {
    await signInAs(role);
    expect(await rotateStoreKeyAction(1)).toEqual({ status: "refused", message: "Your role can't change store settings." });
    expect(await versions(store)).toEqual([1]);
  });

  it("refuses a stale page and a bad version in words", async () => {
    await signInAs("store_manager");
    await rotateStoreKeyAction(1);
    expect(await rotateStoreKeyAction(1)).toEqual({ status: "refused", message: "Someone else just rotated it. The page has the new version." });
    expect(await rotateStoreKeyAction("one")).toEqual({ status: "refused", message: "Reload the page and try again." });
    expect(await rotateStoreKeyAction(0)).toEqual({ status: "refused", message: "Reload the page and try again." });
    expect(await versions(store)).toEqual([1, 2]);
  });

  it("says so for a store with no key", async () => {
    await signInAs("store_manager");
    await db.delete(storeKeys).where(eq(storeKeys.storeId, store));
    expect(await rotateStoreKeyAction(1)).toEqual({ status: "refused", message: "This store has no encryption key to rotate." });
  });

  it("sends a signed-out visitor to sign in", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(rotateStoreKeyAction(1)).rejects.toThrow("redirect:/sign-in");
  });
});
