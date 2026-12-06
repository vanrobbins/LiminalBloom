// The request actions (spec 0.7.1 5.1): the person is always the session's, the guard comes first, and of the
// browser only the name and a request id are read.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSignedIn: vi.fn(),
  send: vi.fn(),
  withdraw: vi.fn(),
  sendUpgrade: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ limiter: { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) } }));
vi.mock("@/lib/current-member", () => ({ requireSignedIn: mocks.requireSignedIn }));
vi.mock("@/lib/companies/request", () => ({ sendRequest: mocks.send, withdrawRequest: mocks.withdraw }));

vi.mock("@/lib/companies/request-upgrade", () => ({ sendUpgradeRequest: mocks.sendUpgrade }));

import { limiter } from "@/lib/auth";

import { sendCompanyRequestAction, sendUpgradeRequestAction, withdrawCompanyRequestAction } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSignedIn.mockResolvedValue({ kind: "no-store", user: { id: "u1", name: "Van", email: "van@example.com" } });
  mocks.send.mockResolvedValue({ status: "done", id: "r1" });
  mocks.withdraw.mockResolvedValue({ status: "done" });
});

describe("sendCompanyRequestAction", () => {
  it("sends for the session's person, whatever the form claims, and passes the name on to be cleaned", async () => {
    expect(await sendCompanyRequestAction("  Acme  ")).toEqual({ status: "done", id: "r1" });
    expect(mocks.send).toHaveBeenCalledWith("u1", "  Acme  ");
  });

  it("sends nothing for a signed-out visitor: the guard redirects first", async () => {
    mocks.requireSignedIn.mockRejectedValue(new Error("redirect:/sign-in"));
    await expect(sendCompanyRequestAction("Acme")).rejects.toThrow("redirect:/sign-in");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("passes a refusal on as it is", async () => {
    mocks.send.mockResolvedValue({ status: "owner" });
    expect(await sendCompanyRequestAction("Acme")).toEqual({ status: "owner" });
  });
});

describe("withdrawCompanyRequestAction", () => {
  it("withdraws the session person's request by its id", async () => {
    expect(await withdrawCompanyRequestAction("r1")).toEqual({ status: "done" });
    expect(mocks.withdraw).toHaveBeenCalledWith("u1", "r1");
  });

  it.each([undefined, "", 7, {}, "x".repeat(101)])("an id of %j is gone, not passed on", async (id) => {
    expect(await withdrawCompanyRequestAction(id)).toEqual({ status: "gone" });
    expect(mocks.withdraw).not.toHaveBeenCalled();
  });

  it("does nothing for a signed-out visitor", async () => {
    mocks.requireSignedIn.mockRejectedValue(new Error("redirect:/sign-in"));
    await expect(withdrawCompanyRequestAction("r1")).rejects.toThrow("redirect:/sign-in");
    expect(mocks.withdraw).not.toHaveBeenCalled();
  });
});

describe("sendUpgradeRequestAction", () => {
  it("asks for the session's person and the named store, and passes the outcome on", async () => {
    mocks.sendUpgrade.mockResolvedValue({ status: "done", id: "r2" });
    expect(await sendUpgradeRequestAction("s1", "Downtown")).toEqual({ status: "done", id: "r2" });
    expect(mocks.sendUpgrade).toHaveBeenCalledWith("u1", "s1", "Downtown");
  });

  it("sends nothing for a signed-out visitor, or for a store id that is not text", async () => {
    expect(await sendUpgradeRequestAction(5, "Downtown")).toEqual({ status: "refused", reason: "store-gone" });
    mocks.requireSignedIn.mockRejectedValue(new Error("redirect:/sign-in"));
    await expect(sendUpgradeRequestAction("s1", "Downtown")).rejects.toThrow("redirect:/sign-in");
    expect(mocks.sendUpgrade).not.toHaveBeenCalled();
  });

  it("refuses a paused person and one who still needs two-step sign-in, before the limit and the write", async () => {
    mocks.requireSignedIn.mockResolvedValue({ kind: "paused", user: { id: "u1" }, stores: [] });
    expect(await sendUpgradeRequestAction("s1", "Downtown")).toEqual({ status: "refused", reason: "paused" });
    mocks.requireSignedIn.mockResolvedValue({ kind: "needs-two-factor", user: { id: "u1" } });
    expect(await sendUpgradeRequestAction("s1", "Downtown")).toEqual({ status: "refused", reason: "two-factor" });
    expect(mocks.sendUpgrade).not.toHaveBeenCalled();
    expect(limiter.limit).not.toHaveBeenCalled();
  });
});

describe("the hourly limit on requests (0.8.11)", () => {
  it("counts sends, upgrade sends and withdrawals under one key, 5 an hour, and writes nothing past it", async () => {
    await sendCompanyRequestAction("Acme");
    await withdrawCompanyRequestAction("r1");
    await sendUpgradeRequestAction("s1", "Downtown");
    expect(limiter.limit).toHaveBeenCalledTimes(3);
    for (const call of vi.mocked(limiter.limit).mock.calls) expect(call).toEqual(["company-request:u1", expect.objectContaining({ max: 5, windowSec: 3600 })]);
    vi.mocked(limiter.limit).mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    vi.clearAllMocks();
    expect(await sendCompanyRequestAction("Acme")).toEqual({ status: "too-many" });
    expect(await withdrawCompanyRequestAction("r1")).toEqual({ status: "too-many" });
    expect(await sendUpgradeRequestAction("s1", "Downtown")).toEqual({ status: "too-many" });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.withdraw).not.toHaveBeenCalled();
    expect(mocks.sendUpgrade).not.toHaveBeenCalled();
    vi.mocked(limiter.limit).mockResolvedValue({ ok: true, retryAfterMs: 0 });
  });
});
