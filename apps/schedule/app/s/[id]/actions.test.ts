import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), limit: vi.fn(), planAccess: vi.fn(),
  saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: mocks.limit } }));
vi.mock("@/lib/db", () => ({ getDb: () => "db" }));
vi.mock("@liminal-bloom/scheduler/plans", () => ({ planAccess: mocks.planAccess }));
vi.mock("@liminal-bloom/scheduler/server", () => ({ saveDay: mocks.saveDay, createDay: mocks.createDay, deleteDay: mocks.deleteDay, saveCategories: mocks.saveCategories }));

import { createDay, deleteDay, saveCategories, saveDay } from "@/app/s/[id]/actions";

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.requireUser.mockResolvedValue({ user: { id: "u1", name: "Vee", email: "v@x" } });
  mocks.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
  mocks.planAccess.mockResolvedValue("editor");
  for (const m of [mocks.saveDay, mocks.createDay, mocks.deleteDay, mocks.saveCategories]) m.mockResolvedValue({ ok: true });
});

const all = (id: string) => [() => saveDay(id, {}), () => createDay(id, {}), () => deleteDay(id, {}), () => saveCategories(id, {})];

describe("plan actions", () => {
  it("refuse a viewer and a stranger before the limit or the package", async () => {
    for (const role of ["viewer", null]) {
      mocks.planAccess.mockResolvedValue(role);
      for (const run of all("p1")) await expect(run()).resolves.toEqual({ ok: false, reason: "forbidden" });
    }
    expect(mocks.limit).not.toHaveBeenCalled();
    for (const m of [mocks.saveDay, mocks.createDay, mocks.deleteDay, mocks.saveCategories]) expect(m).not.toHaveBeenCalled();
  });

  it("save: 60 a minute on the shared key; over the limit the package does not run", async () => {
    mocks.limit.mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    await expect(saveDay("p1", {})).resolves.toEqual({ ok: false, reason: "limited" });
    expect(mocks.limit).toHaveBeenCalledWith("schedule-save:u1", { name: "schedule-save", max: 60, windowSec: 60 });
    expect(mocks.saveDay).not.toHaveBeenCalled();
  });

  it("calls the package with deps carrying the plan id, for an owner and an editor", async () => {
    for (const role of ["owner", "editor"]) {
      mocks.planAccess.mockResolvedValue(role);
      await saveDay("p1", { a: 1 });
      const [deps, input] = mocks.saveDay.mock.calls.at(-1)!;
      expect(deps).toMatchObject({ planId: "p1", actorName: "Vee" });
      expect(deps.storeId).toBeUndefined();
      await expect(deps.canEdit()).resolves.toBe(true);
      expect(input).toEqual({ a: 1 });
    }
    expect(mocks.planAccess).toHaveBeenCalledWith("db", "p1", "u1");
  });

  it("signed out: requireUser redirects first", async () => {
    mocks.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(createDay("p1", {})).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.planAccess).not.toHaveBeenCalled();
  });
});
