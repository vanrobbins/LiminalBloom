// The terms gate (0.8.10.5): a person whose stored version is not the current one is `needs-terms`, read before any store;
// the page and action guards send them to /agree (with the page they asked for), and the account-holder guard lets them in.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  resolveAccess: vi.fn(),
  path: { current: null as string | null },
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers(mocks.path.current ? { "x-path": mocks.path.current } : {}) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/lib/email-confirm", () => ({ confirmationRequired: () => false }));
vi.mock("@/lib/access/resolve", () => ({ resolveAccess: mocks.resolveAccess }));
vi.mock("@/lib/two-factor/has-second-factor", () => ({ hasSecondFactor: async () => true }));
vi.mock("@/lib/admin/is-admin", () => ({ isPlatformAdmin: async () => false }));
vi.mock("@/lib/help/badge", () => ({ helpRepliesFor: async () => 0 }));
vi.mock("@/lib/presence/status", () => ({ readOwnStatus: async () => ({}) }));
vi.mock("@/lib/paused", () => ({ pausedStoresOf: async () => [] }));

import { getCurrentMember, requireAccountHolder, requireAccountPerson, requireMember, requireOpenAccount, requireSignedIn } from "./current-member";

const USER = { id: "u", name: "Van", email: "van@example.com" };
const as = (termsVersion: string | null | undefined) => mocks.getSession.mockResolvedValue({ user: { ...USER, emailVerified: true, termsVersion }, session: { activeStoreId: "s" } });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.path.current = null;
  mocks.resolveAccess.mockResolvedValue({ activeStoreId: null, role: null, switches: new Set(), requiresTwoFactor: false, stores: [], company: null });
});

describe("needs-terms", () => {
  it("is the kind for a null, missing or old version, and nothing of a store is read", async () => {
    for (const stored of [null, undefined, "2020-01-01"]) {
      as(stored);
      expect(await getCurrentMember.call(null)).toEqual({ kind: "needs-terms", user: USER });
    }
    expect(mocks.resolveAccess).not.toHaveBeenCalled();
  });

  it("is not the kind for a newer version either (the other app deployed first)", async () => {
    as("2999-01-01");
    expect((await getCurrentMember()).kind).toBe("no-store");
  });

  it("is not the kind for the current version", async () => {
    as(TERMS_VERSION);
    expect((await getCurrentMember()).kind).toBe("no-store");
    expect(mocks.resolveAccess).toHaveBeenCalled();
  });

  it("sends requireMember to /agree with the page asked for, and without one when the path is unsafe or /agree itself", async () => {
    as(null);
    mocks.path.current = "/products?q=a";
    await expect(requireMember()).rejects.toThrow(`redirect:/agree?next=${encodeURIComponent("/products?q=a")}`);
    mocks.path.current = "//evil.example";
    await expect(requireMember()).rejects.toThrow("redirect:/agree");
    mocks.path.current = "/agree?next=/home";
    await expect(requireMember()).rejects.toThrow(/^redirect:\/agree$/);
  });

  it("sends requireSignedIn, requireOpenAccount and requireAccountPerson to /agree too", async () => {
    as(null);
    await expect(requireSignedIn()).rejects.toThrow("redirect:/agree");
    await expect(requireOpenAccount()).rejects.toThrow("redirect:/agree");
    await expect(requireAccountPerson()).rejects.toThrow("redirect:/agree");
  });

  it("lets requireAccountHolder through (agree, download, delete), and sends signed-out away", async () => {
    as(null);
    expect(await requireAccountHolder()).toEqual(USER);
    mocks.getSession.mockResolvedValue(null);
    await expect(requireAccountHolder()).rejects.toThrow("redirect:/sign-in");
  });
});
