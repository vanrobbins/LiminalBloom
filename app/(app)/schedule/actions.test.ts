// Who may change the schedule (0.8.2 spec §8): each action is refused without schedule.edit and reaches nothing; with it,
// the package gets deps for the session's store and person, never ones the request names. The package is stood in for.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeLimiter, type Limiter } from "@liminal-bloom/services/limits";

const fake = vi.hoisted(() => ({
  saveDay: vi.fn(async () => ({ ok: true, version: 2 }) as unknown),
  createDay: vi.fn(async () => ({ ok: true, dayId: "d", version: 1 }) as unknown),
  deleteDay: vi.fn(async () => ({ ok: true }) as unknown),
  saveCategories: vi.fn(async () => ({ ok: true, categories: [] }) as unknown),
  scheduleDeps: vi.fn((storeId: string, person: { id: string; name: string }) => ({ storeId, person }) as unknown),
  limiter: undefined as Limiter | undefined,
}));
vi.mock("@/lib/current-member");
// The app's limiter: real but in memory, started fresh for each test (60 saves a minute per person).
vi.mock("@/lib/auth", () => ({ limiter: { limit: (...args: Parameters<Limiter["limit"]>) => fake.limiter!.limit(...args) } }));
vi.mock("@/lib/schedule/deps", () => ({ scheduleDeps: fake.scheduleDeps }));
vi.mock("@liminal-bloom/scheduler/server", () => ({ saveDay: fake.saveDay, createDay: fake.createDay, deleteDay: fake.deleteDay, saveCategories: fake.saveCategories }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { createDay, deleteDay, saveCategories, saveDay } from "./actions";

let who = memberWith("store_a", []);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", switches);
};
beforeEach(() => {
  vi.clearAllMocks();
  fake.limiter = makeLimiter({ limits: "memory", upstash: undefined });
  as();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const calls = { saveDay, createDay, deleteDay, saveCategories };

describe("every action", () => {
  it("is refused without schedule.edit (view alone is not enough) and builds no deps, runs nothing", async () => {
    for (const grant of [[], ["view"]] as Switch[][]) {
      as(...grant);
      for (const act of Object.values(calls)) expect(await act({})).toEqual({ ok: false, reason: "forbidden" });
    }
    expect(fake.scheduleDeps).not.toHaveBeenCalled();
    for (const name of ["saveDay", "createDay", "deleteDay", "saveCategories"] as const) expect(fake[name]).not.toHaveBeenCalled();
  });

  it("takes the guard's switch name from schedule.edit", async () => {
    as("view", "schedule.edit");
    await saveDay({});
    expect(currentMember.requireSwitchForAction).toHaveBeenCalledWith("schedule.edit");
  });

  it("calls the package with the session's store and person, whatever the request says, and passes the input on", async () => {
    as("view", "schedule.edit");
    const input = { dayId: "x", storeId: "store_b", actor: { id: "someone-else" } };
    for (const [name, act] of Object.entries(calls)) {
      await act(input);
      expect(fake[name as keyof typeof fake]).toHaveBeenCalledWith({ storeId: "store_a", person: { id: "member-123", name: "Test User" } }, input);
    }
    expect(fake.scheduleDeps).toHaveBeenCalledTimes(4);
    expect(fake.scheduleDeps).toHaveBeenCalledWith("store_a", { id: "member-123", name: "Test User" });
  });

  it("refuses the 61st save in a minute as limited, before the package runs, and counts each person apart", async () => {
    as("view", "schedule.edit");
    for (let i = 0; i < 60; i++) expect(await saveDay({})).toEqual({ ok: true, version: 2 });
    fake.saveDay.mockClear();
    expect(await saveDay({})).toEqual({ ok: false, reason: "limited" });
    expect(fake.saveDay).not.toHaveBeenCalled();
    expect(fake.scheduleDeps).toHaveBeenCalledTimes(60);
    // Another person in the same store has their own 60.
    who = { ...memberWith("store_a", ["view", "schedule.edit"]), user: { ...who.user, id: "member-456" } } as typeof who;
    expect(await saveDay({})).toEqual({ ok: true, version: 2 });
  });

  it("carries the package's answer through", async () => {
    as("view", "schedule.edit");
    expect(await saveDay({})).toEqual({ ok: true, version: 2 });
    fake.saveDay.mockResolvedValueOnce({ ok: false, reason: "conflict", day: null });
    expect(await saveDay({})).toEqual({ ok: false, reason: "conflict", day: null });
  });
});
