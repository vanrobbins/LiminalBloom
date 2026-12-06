// The real createStore action, with Better Auth and Next stood in for and the
// time zone write running against the dev database (like lib/store-settings.test.ts).
// The creator is a Store Manager, as the store-creation hook makes them.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  createOrganization: vi.fn(),
  // Next's redirect() throws to stop the action; so does this stand-in.
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
      createOrganization: mocks.createOrganization,
    },
  },
}));

// The real time zone write, which one test makes fail the way a dropped connection would.
const settings = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock("@/lib/store-settings", async (original) => {
  const real = await original<typeof import("@/lib/store-settings")>();
  return {
    ...real,
    setStoreTimezone: async (...args: Parameters<typeof real.setStoreTimezone>) => {
      if (settings.fail) throw settings.fail;
      return real.setStoreTimezone(...args);
    },
  };
});

// The real active-store write, which one test makes fail the way a dropped connection would.
const active = vi.hoisted(() => ({ fail: null as Error | null }));
vi.mock("@/lib/access/set-active-store", async (original) => {
  const real = await original<typeof import("@/lib/access/set-active-store")>();
  return {
    ...real,
    setActiveStore: async (...args: Parameters<typeof real.setActiveStore>) => {
      if (active.fail) throw active.fail;
      return real.setActiveStore(...args);
    },
  };
});

import { db } from "@/db";
import { member, organization, user } from "@/db/auth-schema";
import { storeSettings, storeSuspensions } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { makeSession, sessionStore } from "@/lib/access/test-session";
import { dropStores } from "@/lib/products/test-stores";
import { MAX_STORES_CREATED, storesCreatedBy } from "@/lib/store-create-limit";
import { storeSettingsFor } from "@/lib/store-settings";

import { createStore } from "./actions";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

/** What Better Auth and its afterCreateOrganization hook leave behind: a store, its five roles, its creator in `role`, Pacific. */
async function createdStore(role: "store_manager" | "sales_associate" = "store_manager"): Promise<{ storeId: string; userId: string; sessionId: string }> {
  const { store: storeId, roles } = await makeStoreWithRoles("create-action");
  const { userId } = await makePerson(storeId, roles[role]);
  await db.insert(storeSettings).values({ storeId, timezone: "America/Los_Angeles" });
  // The session works in no store yet: the action must move it to the new one.
  const sessionId = await makeSession(userId);
  mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Test person", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { id: sessionId, activeStoreId: null } });
  mocks.createOrganization.mockResolvedValue({ id: storeId });
  return { storeId, userId, sessionId };
}

function form(name: string, timezone: string): FormData {
  const data = new FormData();
  data.set("name", name);
  data.set("timezone", timezone);
  return data;
}

beforeEach(() => vi.clearAllMocks());

describe("createStore", () => {
  it("gives the new store the time zone its creator chose", async () => {
    const { storeId } = await createdStore();
    await expect(createStore(null, form("Pioneer Place", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/setup");
    expect(await storeSettingsFor(storeId)).toEqual({ timezone: "America/Denver", version: 2 });
  });

  it("makes the new store the session's and the person's remembered store, and leaves the old active organization alone", async () => {
    const { storeId, userId, sessionId } = await createdStore();
    await expect(createStore(null, form("Pioneer Place", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect(await sessionStore(sessionId)).toBe(storeId);
    expect((await db.select({ last: user.lastActiveStoreId }).from(user).where(eq(user.id, userId)))[0].last).toBe(storeId);
    // Without this the call also moves the session's activeOrganizationId, which nothing reads any more (B0).
    expect(mocks.createOrganization.mock.calls[0][0].body).toMatchObject({ name: "Pioneer Place", keepCurrentActiveOrganization: true });
  });

  it("stores the runtime's spelling of a zone the browser spelled differently", async () => {
    const { storeId } = await createdStore();
    await expect(createStore(null, form("Lloyd Center", "america/denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect((await storeSettingsFor(storeId))?.timezone).toBe("America/Denver");
  });

  it("refuses a person whose role requires two-factor and who has none: no store is made, and the session isn't asked for further", async () => {
    const { userId, sessionId } = await createdStore();
    await db.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, userId));
    expect(await createStore(null, form("Pioneer Place", "America/Denver"))).toEqual({ error: "Set up two-step sign-in on Account first." });
    expect(mocks.createOrganization).not.toHaveBeenCalled();
    expect(await sessionStore(sessionId)).toBeNull();
  });

  it("lets a person whose stores are all paused make a store: pausing is per store (DECISIONS 11-23)", async () => {
    const { storeId } = await createdStore();
    await db.insert(storeSuspensions).values({ storeId, reason: "db test", suspendedByName: "Test" });
    await expect(createStore(null, form("Fresh Start", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.createOrganization).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith("/setup");
  });

  it("sends a signed-out visitor to sign in before anything else", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(createStore(null, form("Pioneer Place", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/sign-in");
    expect(mocks.createOrganization).not.toHaveBeenCalled();
  });

  it("refuses a name that is too short or longer than 60 characters, before making any store", async () => {
    await createdStore();
    const refusal = { error: "Give the store a name of 2 to 60 characters." };
    expect(await createStore(null, form(" a ", "America/Denver"))).toEqual(refusal);
    expect(await createStore(null, form("x".repeat(61), "America/Denver"))).toEqual(refusal);
    expect(mocks.createOrganization).not.toHaveBeenCalled();
    await expect(createStore(null, form(` ${"x".repeat(60)} `, "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
  });

  it("refuses an eleventh store from one creator, and doesn't count stores they were only invited to", async () => {
    const { userId } = await createdStore();
    const ids = Array.from({ length: MAX_STORES_CREATED }, (_, i) => `test_cap_${userId.slice(-8)}_${i}`);
    try {
      await db.insert(organization).values(ids.map((id) => ({ id, name: id, slug: id, createdAt: new Date() })));
      await db.insert(member).values(ids.map((id, i) => ({ id: `m_${id}`, organizationId: id, userId, role: i === 0 ? "member" : "owner", createdAt: new Date() })));
      // Nine owned, one only joined: still room for one.
      expect(await storesCreatedBy(userId)).toBe(MAX_STORES_CREATED - 1);
      await db.update(member).set({ role: "owner" }).where(eq(member.id, `m_${ids[0]}`));
      expect(await createStore(null, form("Pioneer Place", "America/Denver"))).toEqual({ error: "You have already made 10 stores. Ask us if you need more." });
      expect(mocks.createOrganization).not.toHaveBeenCalled();
    } finally {
      await db.delete(organization).where(inArray(organization.id, ids));
    }
  });

  it("refuses a zone that isn't one, before making any store", async () => {
    await createdStore();
    expect(await createStore(null, form("Pioneer Place", "Mars/Olympus"))).toEqual({ error: "Choose the store's time zone from the list." });
    expect(mocks.createOrganization).not.toHaveBeenCalled();
  });

  it("still makes the store, and says so in the log, when the zone can't be saved", async () => {
    const { storeId } = await createdStore("sales_associate");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createStore(null, form("Washington Square", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
    expect(logged).toHaveBeenCalledWith("create-store: time zone not saved", storeId, "forbidden");
    expect(await storeSettingsFor(storeId)).toEqual({ timezone: "America/Los_Angeles", version: 1 });
    logged.mockRestore();
  });

  it("goes on to the store when the zone write throws, so a retry can't make a second store (B4)", async () => {
    const { storeId, sessionId } = await createdStore();
    settings.fail = new Error("Connection terminated unexpectedly");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(createStore(null, form("Clackamas", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
      expect(await sessionStore(sessionId)).toBe(storeId);
      expect(mocks.redirect).toHaveBeenCalledWith("/setup");
      expect(mocks.createOrganization).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledWith("create-store: time zone not saved", storeId, settings.fail);
    } finally {
      settings.fail = null;
      logged.mockRestore();
    }
  });

  it("goes on to /setup when the active store can't be set: the store exists, so no \"could not create\" and no second store", async () => {
    const { storeId, sessionId } = await createdStore();
    active.fail = new Error("Connection terminated unexpectedly");
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(createStore(null, form("Beaverton", "America/Denver"))).rejects.toThrow("NEXT_REDIRECT");
      expect(mocks.redirect).toHaveBeenCalledWith("/setup");
      expect(mocks.createOrganization).toHaveBeenCalledTimes(1);
      expect(logged).toHaveBeenCalledWith("create-store: active store not set", storeId, active.fail);
      expect(await sessionStore(sessionId)).toBeNull();
    } finally {
      active.fail = null;
      logged.mockRestore();
    }
  });
});
