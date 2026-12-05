import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  limit: vi.fn(),
  createPlan: vi.fn(),
  renamePlan: vi.fn(),
  deletePlan: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: mocks.limit } }));
vi.mock("@/lib/db", () => ({ getDb: () => "db" }));
vi.mock("@liminal-bloom/scheduler/plans", () => ({ createPlan: mocks.createPlan, renamePlan: mocks.renamePlan, deletePlan: mocks.deletePlan }));

import { createSchedule, deleteSchedule, renameSchedule } from "@/app/actions";

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.requireUser.mockResolvedValue({ user: { id: "u1" } });
  mocks.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
});

describe("schedule list actions", () => {
  it("create: limits 10 an hour per user, calls the package as that user, revalidates", async () => {
    mocks.createPlan.mockResolvedValue({ ok: true, id: "p1" });
    await expect(createSchedule({ name: "Week", timeZone: "UTC" })).resolves.toEqual({ ok: true, id: "p1" });
    expect(mocks.limit).toHaveBeenCalledWith("u1", { name: "plan-edit", max: 10, windowSec: 3600 });
    expect(mocks.createPlan).toHaveBeenCalledWith("db", "u1", { name: "Week", timeZone: "UTC" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
  });

  it("refuses all three when the limit is hit, without touching the package", async () => {
    mocks.limit.mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    for (const result of [await createSchedule({ name: "a", timeZone: "UTC" }), await renameSchedule({ id: "p", name: "a", timeZone: "UTC" }), await deleteSchedule({ id: "p" })]) {
      expect(result).toMatchObject({ ok: false });
    }
    expect(mocks.createPlan).not.toHaveBeenCalled();
    expect(mocks.renamePlan).not.toHaveBeenCalled();
    expect(mocks.deletePlan).not.toHaveBeenCalled();
  });

  it("signed out: requireUser redirects before anything else runs", async () => {
    mocks.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(deleteSchedule({ id: "p" })).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.limit).not.toHaveBeenCalled();
  });

  it("delete by a non-owner returns the package's refusal in words and does not revalidate", async () => {
    mocks.deletePlan.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(deleteSchedule({ id: "p" })).resolves.toEqual({ ok: false, error: "Only the owner can do that." });
    expect(mocks.deletePlan).toHaveBeenCalledWith("db", "p", "u1");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rename passes the id and fields; create at 20 owned says so", async () => {
    mocks.renamePlan.mockResolvedValue({ ok: true });
    await renameSchedule({ id: "p", name: "New", timeZone: "UTC" });
    expect(mocks.renamePlan).toHaveBeenCalledWith("db", "p", "u1", { name: "New", timeZone: "UTC" });
    mocks.createPlan.mockResolvedValue({ ok: false, error: "limit" });
    await expect(createSchedule({ name: "x", timeZone: "UTC" })).resolves.toMatchObject({ ok: false, error: expect.stringContaining("20 schedules") });
  });

  it("non-string input becomes empty text, which the package refuses", async () => {
    mocks.createPlan.mockResolvedValue({ ok: false, error: "invalid" });
    await createSchedule({ name: 5 as unknown as string, timeZone: null as unknown as string });
    expect(mocks.createPlan).toHaveBeenCalledWith("db", "u1", { name: "", timeZone: "" });
  });
});
