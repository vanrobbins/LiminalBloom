// An unconfirmed address with mail on (0.8.4 spec 4.1 item 4): getCurrentMember answers `unconfirmed` without reading
// any store, and the three guards send the person to /verify-email. Help's guard stays open to them.

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  resolveAccess: vi.fn(),
  required: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/lib/email-confirm", () => ({ confirmationRequired: mocks.required }));
vi.mock("@/lib/access/resolve", () => ({ resolveAccess: mocks.resolveAccess }));
vi.mock("@/lib/two-factor/has-second-factor", () => ({ hasSecondFactor: async () => true }));
vi.mock("@/lib/admin/is-admin", () => ({ isPlatformAdmin: async () => false }));
vi.mock("@/lib/help/badge", () => ({ helpRepliesFor: async () => 0 }));
vi.mock("@/lib/presence/status", () => ({ readOwnStatus: async () => ({}) }));
vi.mock("@/lib/paused", () => ({ pausedStoresOf: async () => [] }));

import { getCurrentMember, requireAccountPerson, requireMember, requireOpenAccount, requireSignedIn } from "./current-member";

const session = (emailVerified: boolean) => ({ user: { id: "u", name: "Van", email: "van@example.com", emailVerified, termsVersion: TERMS_VERSION }, session: { activeStoreId: "s" } });
const USER = { id: "u", name: "Van", email: "van@example.com" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.required.mockReturnValue(true);
});

describe("unconfirmed accounts", () => {
  it("are their own kind, and nothing of a store is read", async () => {
    mocks.getSession.mockResolvedValue(session(false));
    expect(await getCurrentMember()).toEqual({ kind: "unconfirmed", user: USER });
    expect(mocks.resolveAccess).not.toHaveBeenCalled();
  });

  it("requireMember, requireSignedIn and requireAccountPerson redirect to /verify-email", async () => {
    mocks.getSession.mockResolvedValue(session(false));
    await expect(requireMember()).rejects.toThrow("redirect:/verify-email");
    await expect(requireSignedIn()).rejects.toThrow("redirect:/verify-email");
    await expect(requireAccountPerson()).rejects.toThrow("redirect:/verify-email");
  });

  it("Help's guard lets them through", async () => {
    mocks.getSession.mockResolvedValue(session(false));
    expect(await requireOpenAccount()).toEqual({ kind: "unconfirmed", user: USER });
  });

  it("are ordinary members when mail does not require confirmation (outbox, off)", async () => {
    mocks.required.mockReturnValue(false);
    mocks.getSession.mockResolvedValue(session(false));
    mocks.resolveAccess.mockResolvedValue({ activeStoreId: null, role: null, switches: new Set(), requiresTwoFactor: false, stores: [], company: null });
    expect((await getCurrentMember()).kind).toBe("no-store");
  });

  it("a confirmed account is not held back", async () => {
    mocks.getSession.mockResolvedValue(session(true));
    mocks.resolveAccess.mockResolvedValue({ activeStoreId: null, role: null, switches: new Set(), requiresTwoFactor: false, stores: [], company: null });
    expect((await getCurrentMember()).kind).toBe("no-store");
  });
});
