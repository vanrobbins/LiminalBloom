// The real deleteStoreAction with the real current-member, resolveAccess and delete against the dev database: only Better Auth (the
// session, the password check) and the limiter are stood in for, so who may delete is decided by a real role.

import { eq, sql } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  verifyPassword: vi.fn(),
  limit: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession, verifyPassword: mocks.verifyPassword } }, limiter: { limit: mocks.limit } }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { storeDeletions } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { deleteStoreAction } from "./delete-action";

afterAll(async () => {
  await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(sql`${storeDeletions.cleanupDoneAt} is null and ${storeDeletions.storeName} like 'Test store %'`);
  await dropStores();
  await dropPeople();
});

const exists = async (id: string) => (await db.select({ id: organization.id }).from(organization).where(eq(organization.id, id))).length === 1;

describe("deleteStoreAction", () => {
  let store: string;
  let roles: StoreRoles;
  let name: string;

  beforeEach(async () => {
    ({ store, roles } = await makeStoreWithRoles("del-action"));
    name = (await db.select({ name: organization.name }).from(organization).where(eq(organization.id, store)))[0].name;
    mocks.limit.mockReset().mockResolvedValue({ ok: true });
    mocks.verifyPassword.mockReset().mockResolvedValue({ status: true });
  });

  async function signInAs(role: keyof StoreRoles) {
    const { userId } = await makePerson(store, roles[role]);
    mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Van", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { activeStoreId: store, activeOrganizationId: null } });
    return userId;
  }

  it("deletes the standalone store for its Store Manager with the name and password, and records them", async () => {
    const userId = await signInAs("store_manager");
    expect(await deleteStoreAction(store, `  ${name.toUpperCase()} `, "pw")).toEqual({ status: "deleted", name });
    expect(await exists(store)).toBe(false);
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.storeId, store));
    expect(row).toMatchObject({ via: "store", deletedBy: userId, deletedByName: "Van", companyId: null });
  });

  it("refuses a holder of store.settings who is not the Store Manager, and deletes nothing", async () => {
    await db.execute(sql`update role_definitions set switches = array_append(switches, 'store.settings') where id = ${roles.assistant_manager}`);
    await signInAs("assistant_manager");
    expect(await deleteStoreAction(store, name, "pw")).toEqual({ status: "refused", message: "Only the Store Manager can delete this store." });
    expect(await exists(store)).toBe(true);
  });

  it("refuses a VM Worker without store.settings", async () => {
    await signInAs("vm_worker");
    expect(await deleteStoreAction(store, name, "pw")).toMatchObject({ status: "refused", message: "Only the Store Manager can delete this store." });
    expect(await exists(store)).toBe(true);
  });

  it("refuses a wrong name before it spends a password try, and a wrong password in words", async () => {
    await signInAs("store_manager");
    expect(await deleteStoreAction(store, "Somewhere else", "pw")).toMatchObject({ status: "refused", message: "The name doesn't match.", field: "name" });
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    mocks.verifyPassword.mockRejectedValue(new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Invalid password" }));
    expect(await deleteStoreAction(store, name, "wrong")).toMatchObject({ status: "refused", message: "That password isn't right.", field: "password" });
    expect(await exists(store)).toBe(true);
  });

  it("stops at five deletes an hour, before the password", async () => {
    await signInAs("store_manager");
    mocks.limit.mockResolvedValue({ ok: false });
    expect(await deleteStoreAction(store, name, "pw")).toMatchObject({ status: "refused", message: "Too many deletes this hour. Try again later." });
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(await exists(store)).toBe(true);
  });

  it("refuses a store other than the session's active one, and deletes nothing", async () => {
    await signInAs("store_manager");
    const other = await makeStoreWithRoles("del-action-other");
    expect(await deleteStoreAction(other.store, name, "pw")).toEqual({ status: "refused", message: expect.stringMatching(/changed/i) });
    expect(await exists(store)).toBe(true);
    expect(await exists(other.store)).toBe(true);
  });

  it("refuses malformed input", async () => {
    await signInAs("store_manager");
    expect(await deleteStoreAction(store, 5, undefined)).toMatchObject({ status: "refused", message: "Type the store's name and your password." });
  });
});
