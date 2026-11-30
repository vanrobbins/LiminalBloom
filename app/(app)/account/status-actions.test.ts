import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSignedIn: vi.fn(),
  writeOwnStatus: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("@/lib/presence/status", async (orig) => ({
  ...(await orig<typeof import("@/lib/presence/status")>()),
  writeOwnStatus: mocks.writeOwnStatus,
}));
vi.mock("@/lib/current-member", () => ({ requireSignedIn: mocks.requireSignedIn }));

import { setStatusAction } from "./status-actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.writeOwnStatus.mockResolvedValue(4242);
  mocks.requireSignedIn.mockResolvedValue({ kind: "member", user: { id: "u1" } });
});

describe("setStatusAction", () => {
  it("saves the status for the session's own person, text trimmed", async () => {
    expect(await setStatusAction({ status: "dnd", statusText: "  heads down " })).toEqual({ status: "saved", statusAt: 4242 });
    expect(mocks.writeOwnStatus).toHaveBeenCalledWith("u1", { status: "dnd", statusText: "heads down" });
  });

  it("turns empty text into null", async () => {
    await setStatusAction({ status: "away", statusText: "   " });
    expect(mocks.writeOwnStatus).toHaveBeenCalledWith("u1", { status: "away", statusText: null });
  });

  it("works for a signed-in person with no store", async () => {
    mocks.requireSignedIn.mockResolvedValue({ kind: "no-store", user: { id: "u2" } });
    expect(await setStatusAction({ status: "online", statusText: null })).toEqual({ status: "saved", statusAt: 4242 });
    expect(mocks.writeOwnStatus).toHaveBeenCalledWith("u2", { status: "online", statusText: null });
  });

  it("ignores a user id the browser sends", async () => {
    await setStatusAction({ status: "online", statusText: null, userId: "someone-else" });
    expect(mocks.writeOwnStatus).toHaveBeenCalledWith("u1", { status: "online", statusText: null });
  });

  it.each([[{ status: "busy", statusText: null }], [{ status: "online", statusText: "x".repeat(61) }], ["online"], [undefined]])(
    "refuses %j and saves nothing",
    async (input) => {
      expect(await setStatusAction(input)).toEqual({ status: "invalid" });
      expect(mocks.writeOwnStatus).not.toHaveBeenCalled();
    },
  );

  it("sends a signed-out visitor to sign in and saves nothing", async () => {
    mocks.requireSignedIn.mockImplementation(async () => mocks.redirect("/sign-in"));
    await expect(setStatusAction({ status: "online", statusText: null })).rejects.toThrow("redirect:/sign-in");
    expect(mocks.writeOwnStatus).not.toHaveBeenCalled();
  });
});
