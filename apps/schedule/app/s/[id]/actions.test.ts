import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(), limit: vi.fn(), planAccess: vi.fn(),
  saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: mocks.limit } }));
vi.mock("@/lib/db", () => ({ getDb: () => "db" }));
vi.mock("@liminal-bloom/scheduler/plans", async () => ({
  planAccess: mocks.planAccess,
  isPlanId: (await vi.importActual<typeof import("@liminal-bloom/scheduler/plans")>("@liminal-bloom/scheduler/plans")).isPlanId,
}));
vi.mock("@liminal-bloom/scheduler/server", () => ({ saveDay: mocks.saveDay, createDay: mocks.createDay, deleteDay: mocks.deleteDay, saveCategories: mocks.saveCategories }));

import { createDay, deleteDay, saveCategories, saveDay } from "@/app/s/[id]/actions";

const P1 = "11111111-1111-4111-8111-111111111111";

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
      for (const run of all(P1)) await expect(run()).resolves.toEqual({ ok: false, reason: "forbidden" });
    }
    expect(mocks.limit).not.toHaveBeenCalled();
    for (const m of [mocks.saveDay, mocks.createDay, mocks.deleteDay, mocks.saveCategories]) expect(m).not.toHaveBeenCalled();
  });

  it("createDay, deleteDay and saveCategories take a hit from the same 60-a-minute limit, and stop when it is hit", async () => {
    for (const run of [() => createDay(P1, {}), () => deleteDay(P1, {}), () => saveCategories(P1, {})]) {
      mocks.limit.mockClear();
      await run();
      expect(mocks.limit).toHaveBeenCalledWith("schedule-save:u1", { name: "schedule-save", max: 60, windowSec: 60 });
    }
    mocks.limit.mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    mocks.createDay.mockClear(); mocks.deleteDay.mockClear(); mocks.saveCategories.mockClear();
    await expect(createDay(P1, {})).resolves.toMatchObject({ ok: false, reason: "refused" });
    await expect(deleteDay(P1, {})).resolves.toEqual({ ok: false, reason: "limited" });
    await expect(saveCategories(P1, {})).resolves.toMatchObject({ ok: false, reason: "refused" });
    for (const m of [mocks.createDay, mocks.deleteDay, mocks.saveCategories]) expect(m).not.toHaveBeenCalled();
  });

  it("a plan id that is not a UUID is refused before any database read", async () => {
    for (const run of [() => saveDay("not-a-uuid", {}), () => createDay("nope", {}), () => deleteDay("1", {}), () => saveCategories("x", {})]) {
      await expect(run()).resolves.toEqual({ ok: false, reason: "forbidden" });
    }
    expect(mocks.planAccess).not.toHaveBeenCalled();
  });

  it("actorName is the person's name, else \"Someone\", never their email", async () => {
    mocks.requireUser.mockResolvedValue({ user: { id: "u1", name: "", email: "v@x" } });
    await saveDay(P1, {});
    expect(mocks.saveDay.mock.calls.at(-1)![0].actorName).toBe("Someone");
  });

  it("save: 60 a minute on the shared key; over the limit the package does not run", async () => {
    mocks.limit.mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    await expect(saveDay(P1, {})).resolves.toEqual({ ok: false, reason: "limited" });
    expect(mocks.limit).toHaveBeenCalledWith("schedule-save:u1", { name: "schedule-save", max: 60, windowSec: 60 });
    expect(mocks.saveDay).not.toHaveBeenCalled();
  });

  it("calls the package with deps carrying the plan id, for an owner and an editor", async () => {
    for (const role of ["owner", "editor"]) {
      mocks.planAccess.mockResolvedValue(role);
      await saveDay(P1, { a: 1 });
      const [deps, input] = mocks.saveDay.mock.calls.at(-1)!;
      expect(deps).toMatchObject({ planId: P1, actorName: "Vee" });
      expect(deps.storeId).toBeUndefined();
      await expect(deps.canEdit()).resolves.toBe(true);
      expect(input).toEqual({ a: 1 });
    }
    expect(mocks.planAccess).toHaveBeenCalledWith("db", P1, "u1");
  });

  it("signed out: requireUser redirects first", async () => {
    mocks.requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(createDay(P1, {})).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.planAccess).not.toHaveBeenCalled();
  });
});
