// The invitation page sends a signed-in person who has not agreed to the current terms to /agree and back here (0.8.11 review A1).

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), look: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));
vi.mock("@/lib/access/invitation-look", () => ({ lookInvitation: mocks.look }));
vi.mock("@/components/invite/invite-view", () => ({ InviteView: () => null }));

import InvitePage from "./page";

const person = { id: "u1", email: "a@example.test" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.look.mockResolvedValue({ status: "gone" });
});

describe("/invite/[id]", () => {
  it("redirects a person with out-of-date terms to /agree, carrying this invitation, and reads nothing about it", async () => {
    mocks.getSession.mockResolvedValue({ user: { ...person, termsVersion: null } });
    await expect(InvitePage({ params: Promise.resolve({ id: "inv 1" }) })).rejects.toThrow(`redirect:/agree?next=${encodeURIComponent("/invite/inv%201")}`);
    expect(mocks.look).not.toHaveBeenCalled();
  });

  it("shows the invitation to a signed-out visitor and to a person who has agreed", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(InvitePage({ params: Promise.resolve({ id: "inv1" }) })).resolves.toBeTruthy();
    mocks.getSession.mockResolvedValue({ user: { ...person, termsVersion: TERMS_VERSION } });
    await expect(InvitePage({ params: Promise.resolve({ id: "inv1" }) })).resolves.toBeTruthy();
    expect(mocks.look).toHaveBeenCalledTimes(2);
  });
});
