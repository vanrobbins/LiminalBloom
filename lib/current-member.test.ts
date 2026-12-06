// Tests for who a request belongs to and what they may do. The membership rule
// is tested against the real database in active-store.test.ts and the role read
// in lib/access/resolve.db.test.ts; here Better Auth and resolveAccess are stood
// in for, to pin down what each kind of visitor gets.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  resolveAccess: vi.fn(),
  isPlatformAdmin: vi.fn(),
  helpReplies: vi.fn(),
  readOwnStatus: vi.fn(),
  // Next's redirect() throws to stop rendering; so does this stand-in.
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
    },
  },
}));
vi.mock("@/lib/access/resolve", () => ({
  resolveAccess: mocks.resolveAccess,
}));
vi.mock("@/lib/two-factor/has-second-factor", () => ({ hasSecondFactor: async () => true }));
vi.mock("@/lib/admin/is-admin", () => ({ isPlatformAdmin: mocks.isPlatformAdmin }));
vi.mock("@/lib/help/badge", () => ({ helpRepliesFor: mocks.helpReplies }));
vi.mock("@/lib/presence/status", () => ({ readOwnStatus: mocks.readOwnStatus }));
// Paused stores are tested in current-member.paused.test.ts; here nothing is paused.
vi.mock("@/lib/paused", () => ({ pausedAmong: async () => new Set<string>(), pausedStoresOf: async () => [] }));

import { can, getCurrentMember, requireMember, requireSignedIn, requireSwitch, requireSwitchForAction } from "./current-member";

const SESSION = {
  user: { id: "user-1", name: "Van", email: "van@example.com", image: null, termsVersion: TERMS_VERSION },
  session: { activeStoreId: "store-b", activeOrganizationId: null },
};

const store = (id: string, name: string) => ({ id, name, companyId: null, companyName: null, regionId: null, regionName: null });
const STORES = [store("store-a", "Pioneer Place"), store("store-b", "Washington Square")];

const MANAGER = { id: "role-1", name: "Store Manager", rank: 100, builtin: "store_manager" };
const SALES = { id: "role-5", name: "Sales Associate", rank: 500, builtin: "sales_associate" };

/** What resolveAccess says for a person in `store` holding `role` and `switches`. */
function access(store: string | null, role: typeof MANAGER | null, switches: string[]) {
  mocks.resolveAccess.mockResolvedValue({ activeStoreId: store, role, switches: new Set(switches), requiresTwoFactor: false, stores: store ? STORES : [], company: null });
}

/** A signed-in member of `store` holding `role` and `switches`, with the store list the shell shows. */
function signedIn(store: string, role: typeof MANAGER | null, switches: string[]) {
  mocks.getSession.mockResolvedValue(SESSION);
  access(store, role, switches);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isPlatformAdmin.mockResolvedValue(false);
  mocks.helpReplies.mockResolvedValue(0);
  // A person with no saved status row is online, with no text (readOwnStatus's own default).
  mocks.readOwnStatus.mockResolvedValue({ status: "online", statusText: null });
});

describe("getCurrentMember", () => {
  it("is signed out without a session, and asks nothing more", async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(await getCurrentMember()).toEqual({ kind: "signed-out" });
    expect(mocks.resolveAccess).not.toHaveBeenCalled();
  });

  it("has no store when membership resolves to none", async () => {
    mocks.getSession.mockResolvedValue(SESSION);
    access(null, null, []);

    expect(await getCurrentMember()).toEqual({ kind: "no-store", user: { id: "user-1", name: "Van", email: "van@example.com" } });
    // The whole session goes in: the new pointer, and the older one for sessions from before 0021.
    expect(mocks.resolveAccess).toHaveBeenCalledWith("user-1", SESSION.session);
  });

  it("is a member working in the membership-checked store", async () => {
    mocks.getSession.mockResolvedValue(SESSION);
    // The session named store-b, but the check fell back to store-a.
    access("store-a", MANAGER, ["view", "store.settings"]);

    expect(await getCurrentMember()).toEqual({
      kind: "member",
      user: { id: "user-1", name: "Van", email: "van@example.com" },
      // Only what the shell shows, with where each store sits (none here: both standalone).
      stores: [
        { id: "store-a", name: "Pioneer Place", companyId: null, companyName: null, regionName: null },
        { id: "store-b", name: "Washington Square", companyId: null, companyName: null, regionName: null },
      ],
      activeStoreId: "store-a",
      // Plain values for client components: no `builtin`, switches as an array.
      role: { id: "role-1", name: "Store Manager", rank: 100 },
      switches: ["view", "store.settings"],
      company: null,
      isPlatformAdmin: false,
      helpReplies: 0,
      ownStatus: { status: "online", statusText: null },
    });
  });

  it("says whether the person is a Liminal Bloom admin, read from the admin table for this person (menu link only)", async () => {
    signedIn("store-a", SALES, ["view"]);
    mocks.isPlatformAdmin.mockResolvedValue(true);

    expect(await getCurrentMember()).toMatchObject({ kind: "member", isPlatformAdmin: true });
    expect(mocks.isPlatformAdmin).toHaveBeenCalledWith("user-1");
  });

  it("carries the count of help replies the person has not opened, asked for this person only", async () => {
    signedIn("store-a", SALES, ["view"]);
    mocks.helpReplies.mockResolvedValue(2);

    expect(await getCurrentMember()).toMatchObject({ kind: "member", helpReplies: 2 });
    expect(mocks.helpReplies).toHaveBeenCalledWith("user-1");
  });

  it("does not ask the admin table of a visitor with no session or no store", async () => {
    mocks.getSession.mockResolvedValue(null);
    await getCurrentMember();
    expect(mocks.isPlatformAdmin).not.toHaveBeenCalled();
  });

  it("carries no role and view only for a member with no role", async () => {
    signedIn("store-a", null, ["view"]);

    const member = await getCurrentMember();
    expect(member).toMatchObject({ kind: "member", role: null, switches: ["view"] });
  });
});

describe("can", () => {
  it("tests a member's switches", async () => {
    signedIn("store-a", MANAGER, ["view", "store.settings"]);

    const member = await requireMember();
    expect(can(member, "store.settings")).toBe(true);
    expect(can(member, "products.edit")).toBe(false);
  });
});

describe("requireMember", () => {
  it("sends a signed-out visitor to sign in", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(requireMember()).rejects.toThrow("redirect:/sign-in");
  });

  it("sends a person with no store to the welcome page (accept an invitation or create a store)", async () => {
    mocks.getSession.mockResolvedValue(SESSION);
    access(null, null, []);
    await expect(requireMember()).rejects.toThrow("redirect:/welcome");
  });

  it("returns the member and redirects nowhere", async () => {
    signedIn("store-b", SALES, ["view"]);

    const member = await requireMember();

    expect(member.activeStoreId).toBe("store-b");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

describe("requireSignedIn", () => {
  it("sends only a signed-out visitor away", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(requireSignedIn()).rejects.toThrow("redirect:/sign-in");
  });

  it("keeps the page it was asked from as ?next=, and drops one that is not on this site", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(requireSignedIn("/help/new?kind=account&from=/invite")).rejects.toThrow("redirect:/sign-in?next=%2Fhelp%2Fnew%3Fkind%3Daccount%26from%3D%2Finvite");
    await expect(requireSignedIn("//evil.example")).rejects.toThrow("redirect:/sign-in");
  });

  it("lets a member through, and a person with no store, who has an account to name", async () => {
    signedIn("store-a", SALES, ["view"]);
    expect(await requireSignedIn()).toMatchObject({ kind: "member" });
    mocks.getSession.mockResolvedValue(SESSION);
    access(null, null, []);
    expect(await requireSignedIn()).toEqual({ kind: "no-store", user: { id: "user-1", name: "Van", email: "van@example.com" } });
  });
});
