import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), limit: vi.fn(), planAccess: vi.fn(), leavePlan: vi.fn(), sharePlan: vi.fn(), changeShare: vi.fn(), removeShare: vi.fn(),
  send: vi.fn(), mode: { value: "outbox" }, scheduleUrlFor: vi.fn(), planName: { value: "Week" as string | null }, pending: [] as Promise<void>[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => mocks.pending.push(fn()) }));
vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser, scheduleUrlFor: mocks.scheduleUrlFor }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: mocks.limit }, mailer: { get mode() { return mocks.mode.value; }, send: mocks.send } }));
vi.mock("@/lib/db", () => ({
  getDb: () => ({ select: () => ({ from: () => ({ where: async () => (mocks.planName.value ? [{ name: mocks.planName.value }] : []) }) }) }),
}));
vi.mock("@liminal-bloom/scheduler/plans", () => ({ planAccess: mocks.planAccess, leavePlan: mocks.leavePlan }));
vi.mock("@liminal-bloom/scheduler/plan-shares", () => ({ sharePlan: mocks.sharePlan, changeShare: mocks.changeShare, removeShare: mocks.removeShare }));

import { changeShareRole, leaveSchedule, removeScheduleShare, shareSchedule } from "@/app/s/[id]/share-actions";

const pending = () => mocks.pending;

beforeEach(() => {
  Object.values(mocks).forEach((m) => typeof m === "function" && "mockReset" in m && m.mockReset());
  pending().length = 0;
  mocks.mode.value = "outbox";
  mocks.planName.value = "Week";
  mocks.requireUser.mockResolvedValue({ user: { id: "u1", name: "Vee", email: "v@x.com" } });
  mocks.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
  mocks.planAccess.mockResolvedValue("owner");
  mocks.scheduleUrlFor.mockImplementation((p: string) => `https://sched.test${p}`);
  mocks.send.mockResolvedValue({ sent: true });
  for (const m of [mocks.changeShare, mocks.removeShare, mocks.leavePlan]) m.mockResolvedValue({ ok: true });
  mocks.sharePlan.mockResolvedValue({ ok: true, created: true });
});

describe("share actions", () => {
  it("refuse a non-owner before the limit or the package", async () => {
    for (const role of ["editor", "viewer", null]) {
      mocks.planAccess.mockResolvedValue(role);
      await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: false, error: "Only the owner can do that." });
      await expect(removeScheduleShare("p1", { email: "a@b.co" })).resolves.toMatchObject({ ok: false });
    }
    expect(mocks.limit).not.toHaveBeenCalled();
    expect(mocks.sharePlan).not.toHaveBeenCalled();
  });

  it("limits to 30 an hour per user", async () => {
    mocks.limit.mockResolvedValue({ ok: false, retryAfterMs: 1 });
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toMatchObject({ ok: false });
    expect(mocks.limit).toHaveBeenCalledWith("plan-share:u1", { name: "plan-share", max: 30, windowSec: 3600 });
    expect(mocks.sharePlan).not.toHaveBeenCalled();
  });

  it("gives the same answer and the same mail whether or not an account exists", async () => {
    // The package answers identically either way; the action sends to the address as typed (lowercased).
    await expect(shareSchedule("p1", { email: " New@B.co ", role: "editor" })).resolves.toEqual({ ok: true });
    await expect(shareSchedule("p1", { email: "old@b.co", role: "editor" })).resolves.toEqual({ ok: true });
    await Promise.all(pending());
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.send.mock.calls[0][0]).toMatchObject({ kind: "share-schedule", to: "new@b.co", url: "https://sched.test/s/p1" });
    expect(mocks.send.mock.calls[0][0].text).toContain("Vee shared the schedule Week with you (can edit)");
  });

  it("refuses sharing with yourself and the 21st person in plain words, and sends nothing", async () => {
    mocks.sharePlan.mockResolvedValueOnce({ ok: false, error: "self" }).mockResolvedValueOnce({ ok: false, error: "limit" });
    await expect(shareSchedule("p1", { email: "v@x.com", role: "viewer" })).resolves.toEqual({ ok: false, error: "That is your own email address." });
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: false, error: "A schedule can be shared with up to 20 people." });
    await Promise.all(pending());
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("a mail failure, a thrown send, mail off or no app URL never fails the share", async () => {
    mocks.send.mockResolvedValueOnce({ sent: false, reason: "failed" }).mockRejectedValueOnce(new Error("boom"));
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: true });
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: true });
    mocks.mode.value = "off";
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: true });
    mocks.mode.value = "outbox";
    mocks.scheduleUrlFor.mockReturnValue(null);
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: true });
    await Promise.all(pending());
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("emails only a newly added person, never a re-share that changes the role", async () => {
    mocks.sharePlan.mockResolvedValue({ ok: true, created: false });
    await expect(shareSchedule("p1", { email: "a@b.co", role: "editor" })).resolves.toEqual({ ok: true });
    await Promise.all(pending());
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("caps share emails at 20 a day per sharer: over it the share stands and no mail goes", async () => {
    mocks.limit.mockImplementation(async (key: string) => ({ ok: !key.startsWith("plan-share-mail"), retryAfterMs: 1 }));
    await expect(shareSchedule("p1", { email: "a@b.co", role: "viewer" })).resolves.toEqual({ ok: true });
    await Promise.all(pending());
    expect(mocks.sharePlan).toHaveBeenCalled();
    expect(mocks.limit).toHaveBeenCalledWith("plan-share-mail:u1", { name: "plan-share-mail", max: 20, windowSec: 86400 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("changes a role and removes a share through the package", async () => {
    await expect(changeShareRole("p1", { email: "a@b.co", role: "editor" })).resolves.toEqual({ ok: true });
    await expect(removeScheduleShare("p1", { email: "a@b.co" })).resolves.toEqual({ ok: true });
    expect(mocks.changeShare).toHaveBeenCalledWith(expect.anything(), "p1", "u1", { email: "a@b.co", role: "editor" });
    expect(mocks.removeShare).toHaveBeenCalledWith(expect.anything(), "p1", "u1", "a@b.co");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("leave removes the caller's own share, and a signed-out caller is redirected first", async () => {
    mocks.planAccess.mockResolvedValue("viewer");
    await expect(leaveSchedule("p1")).resolves.toEqual({ ok: true });
    expect(mocks.leavePlan).toHaveBeenCalledWith(expect.anything(), "p1", "u1");
    mocks.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(leaveSchedule("p1")).rejects.toThrow("NEXT_REDIRECT");
  });
});
