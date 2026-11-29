import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSignedIn: vi.fn(),
  setInAppInvitations: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("@/lib/invitations/settings", () => ({ setInAppInvitations: mocks.setInAppInvitations }));
vi.mock("@/lib/current-member", () => ({ requireSignedIn: mocks.requireSignedIn }));

import { setInAppInvitationsAction } from "./invitations-actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSignedIn.mockResolvedValue({ kind: "member", user: { id: "u1" } });
});

describe("setInAppInvitationsAction", () => {
  it("saves the switch for the session's own person", async () => {
    expect(await setInAppInvitationsAction(false)).toEqual({ status: "saved" });
    expect(mocks.setInAppInvitations).toHaveBeenCalledWith("u1", false);
  });

  it("works for a signed-in person with no store (they reach it on /welcome)", async () => {
    mocks.requireSignedIn.mockResolvedValue({ kind: "no-store", user: { id: "u2" } });
    expect(await setInAppInvitationsAction(true)).toEqual({ status: "saved" });
    expect(mocks.setInAppInvitations).toHaveBeenCalledWith("u2", true);
  });

  it.each([["yes"], [undefined], [1]])("refuses %s and saves nothing", async (input) => {
    expect(await setInAppInvitationsAction(input)).toEqual({ status: "invalid" });
    expect(mocks.setInAppInvitations).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to sign in and saves nothing", async () => {
    mocks.requireSignedIn.mockImplementation(async () => mocks.redirect("/sign-in"));
    await expect(setInAppInvitationsAction(true)).rejects.toThrow("redirect:/sign-in");
    expect(mocks.setInAppInvitations).not.toHaveBeenCalled();
  });
});
