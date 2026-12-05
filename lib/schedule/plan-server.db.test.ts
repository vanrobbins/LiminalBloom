// The package's server functions in plan scope (0.8.4 spec §7.2) against the dev database, through `withPlan`
// (plan_isolation on). Postgres, the plan columns, the plain keys and the plan-only caps are what is under test.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { scheduleBlocks, scheduleCategories, schedulePeople, schedulePlans, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";
import { createDay, deleteDay, loadDay, loadWeek, saveCategories, saveDay } from "@liminal-bloom/scheduler/server";
import type { PlanDeps, Queries } from "@liminal-bloom/scheduler/server";
import { MAX_PLAN_BLOCKS, MAX_PLAN_DAYS } from "@liminal-bloom/scheduler/limits";
import { withPlan } from "@liminal-bloom/scheduler/with-plan";

const owners: string[] = [];
afterAll(async () => {
  for (const id of owners) await db.delete(user).where(eq(user.id, id));
  await dropStores();
  await dropPeople();
});

async function makePlan(label: string, over: Partial<PlanDeps> = {}) {
  const { userId } = await makePerson(await makeStore(`ps-${label}`), null);
  owners.push(userId);
  const [plan] = await db.insert(schedulePlans).values({ ownerId: userId, name: label, timeZone: "America/New_York" }).returning({ id: schedulePlans.id });
  const run = vi.fn(<Q extends Queries>(queries: Q) => withPlan(db, plan.id, queries));
  const check = vi.fn(async () => new Map<string, string>());
  const deps: PlanDeps = { db, planId: plan.id, actorName: "Owner", run, canEdit: async () => true, members: { check }, ...over };
  return { plan: plan.id, deps, run, check };
}

const none = { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } };
const slot = (startsAt: number) => ({ id: randomUUID(), startsAt, endsAt: startsAt + 30 });
const person = (position: number, userId: string | null = null) => ({ id: randomUUID(), name: `P${position}`, roleLabel: null, userId, arrivesAt: null, position });
const block = (startSlotId: string, personIds: string[], over = {}) => ({ id: randomUUID(), startSlotId, span: 1, label: "Set", note: null, categoryId: null, wholeTeam: false, personIds, ...over });
const save = (dayId: string, expectedVersion: number, over: object) => ({ dayId, expectedVersion, ...none, ...over });

async function planDay(label: string) {
  const p = await makePlan(label);
  const made = await createDay(p.deps, { day: "2032-03-01", blocksToo: false });
  if (!made.ok) throw new Error("no day");
  return { ...p, dayId: made.dayId };
}

describe("createDay in plan scope", () => {
  it("makes a day and the six colours for the plan, with no store on any row, once", async () => {
    const p = await makePlan("create");
    const a = await createDay(p.deps, { day: "2032-03-01", blocksToo: false });
    expect(a).toMatchObject({ ok: true, version: 1 });
    await createDay(p.deps, { day: "2032-03-02", blocksToo: false });
    const cats = await db.select().from(scheduleCategories).where(eq(scheduleCategories.planId, p.plan));
    expect(cats.map((c) => c.name).sort()).toEqual(["Break", "Connect", "Process", "Refold", "Set", "Support"]);
    expect(cats.every((c) => c.storeId === null)).toBe(true);
    expect((await db.select().from(schedules).where(eq(schedules.planId, p.plan))).every((d) => d.storeId === null)).toBe(true);
    expect(await loadDay(p.deps, (a as { dayId: string }).dayId)).toMatchObject({ day: "2032-03-01", version: 1 });
    expect((await loadWeek(p.deps, "2032-03-03")).days.map((d) => d.day)).toEqual(["2032-03-01", "2032-03-02"]);
    expect(await createDay(p.deps, { day: "2032-03-01", blocksToo: false })).toEqual({ ok: false, reason: "exists", dayId: (a as { dayId: string }).dayId });
  });

  it("copies another day's times, people and blocks into a new plan day", async () => {
    const p = await planDay("copy");
    const slots = [slot(420), slot(450)];
    const people = [person(0)];
    const b = block(slots[0].id, [people[0].id], { span: 2 });
    expect(await saveDay(p.deps, save(p.dayId, 1, { slots: { upserts: slots, deletes: [] }, people: { upserts: people, deletes: [] }, blocks: { upserts: [b], deletes: [] } }))).toEqual({ ok: true, version: 2 });
    const copy = await createDay(p.deps, { day: "2032-03-02", copyFrom: p.dayId, blocksToo: true });
    expect(copy.ok).toBe(true);
    const d = await loadDay(p.deps, (copy as { dayId: string }).dayId);
    expect(d).toMatchObject({ slots: [{ startsAt: 420 }, { startsAt: 450 }], people: [{ name: "P0" }], blocks: [{ span: 2, label: "Set" }] });
    expect(d?.blocks[0].personIds).toEqual([d?.people[0].id]);
  });
});

describe("saveDay in plan scope", () => {
  it("adds, updates and removes times, people and blocks, and bumps the version", async () => {
    const p = await planDay("save");
    const slots = [slot(420), slot(450), slot(480)];
    const people = [person(0), person(1)];
    const b = block(slots[0].id, [people[0].id], { span: 2 });
    expect(await saveDay(p.deps, save(p.dayId, 1, { slots: { upserts: slots, deletes: [] }, people: { upserts: people, deletes: [] }, blocks: { upserts: [b], deletes: [] } }))).toEqual({ ok: true, version: 2 });
    const rows = await Promise.all([scheduleSlots, schedulePeople, scheduleBlocks].map((t) => db.select().from(t).where(eq(t.scheduleId, p.dayId))));
    expect(rows.every((r) => r.length > 0 && r.every((x) => x.storeId === null))).toBe(true);

    // Changed rows go through bulkUpdate; the block moves to the second person; one time goes.
    const moved = { ...b, label: "Refold", personIds: [people[1].id] };
    const renamed = { ...people[0], name: "Renamed" };
    const out = await saveDay(p.deps, save(p.dayId, 2, { slots: { upserts: [{ ...slots[1], endsAt: 490 }], deletes: [slots[2].id] }, people: { upserts: [renamed], deletes: [] }, blocks: { upserts: [moved], deletes: [] } }));
    expect(out).toEqual({ ok: true, version: 3 });
    const d = await loadDay(p.deps, p.dayId);
    expect(d?.slots.map((s) => [s.startsAt, s.endsAt])).toEqual([[420, 450], [450, 490]]);
    expect(d?.people.find((x) => x.id === people[0].id)?.name).toBe("Renamed");
    expect(d?.blocks[0]).toMatchObject({ label: "Refold", personIds: [people[1].id] });

    expect(await saveDay(p.deps, save(p.dayId, 3, { blocks: { upserts: [], deletes: [b.id] } }))).toEqual({ ok: true, version: 4 });
    expect((await loadDay(p.deps, p.dayId))?.blocks).toEqual([]);
  });

  it("answers conflict for a stale version and refuses a person linked to an account", async () => {
    const p = await planDay("stale");
    expect(await saveDay(p.deps, save(p.dayId, 1, {}))).toEqual({ ok: true, version: 2 });
    expect(await saveDay(p.deps, save(p.dayId, 1, {}))).toMatchObject({ ok: false, reason: "conflict", day: { version: 2 } });
    const linked = await saveDay(p.deps, save(p.dayId, 2, { people: { upserts: [person(0, "some-user")], deletes: [] } }));
    expect(linked).toMatchObject({ ok: false, reason: "refused" });
    expect(p.check).not.toHaveBeenCalled();
    expect((await loadDay(p.deps, p.dayId))?.people).toEqual([]);
  });

  it("runs no statement when canEdit is false", async () => {
    const p = await makePlan("readonly", { canEdit: async () => false });
    expect(await createDay(p.deps, { day: "2032-03-01", blocksToo: false })).toEqual({ ok: false, reason: "forbidden" });
    expect(await saveDay(p.deps, save(randomUUID(), 1, {}))).toEqual({ ok: false, reason: "forbidden" });
    expect(await deleteDay(p.deps, { dayId: randomUUID(), expectedVersion: 1 })).toEqual({ ok: false, reason: "forbidden" });
    expect(await saveCategories(p.deps, { upserts: [], deletes: [] })).toEqual({ ok: false, reason: "forbidden" });
    expect(p.run).not.toHaveBeenCalled();
  });
});

describe("deleteDay and saveCategories in plan scope", () => {
  it("deletes a day with its version and takes its rows with it", async () => {
    const p = await planDay("delete");
    expect(await deleteDay(p.deps, { dayId: p.dayId, expectedVersion: 5 })).toMatchObject({ ok: false, reason: "conflict" });
    expect(await deleteDay(p.deps, { dayId: p.dayId, expectedVersion: 1 })).toEqual({ ok: true });
    expect(await loadDay(p.deps, p.dayId)).toBeNull();
  });

  it("adds, renames and removes colours, refuses a repeated name", async () => {
    const p = await planDay("cats");
    const id = randomUUID();
    const added = await saveCategories(p.deps, { upserts: [{ id, name: "Pour", hue: 20, position: 9, expectedVersion: null }], deletes: [] });
    expect(added).toMatchObject({ ok: true });
    expect(await saveCategories(p.deps, { upserts: [{ id: randomUUID(), name: "pour", hue: 1, position: 10, expectedVersion: null }], deletes: [] })).toMatchObject({ ok: false, reason: "refused" });
    expect(await saveCategories(p.deps, { upserts: [{ id, name: "Pour 2", hue: 25, position: 9, expectedVersion: 1 }], deletes: [] })).toMatchObject({ ok: true });
    expect(await saveCategories(p.deps, { upserts: [], deletes: [{ id, expectedVersion: 2 }] })).toMatchObject({ ok: true });
    expect((await db.select().from(scheduleCategories).where(eq(scheduleCategories.planId, p.plan))).map((c) => c.name)).not.toContain("Pour 2");
  });
});

describe("plan isolation and caps", () => {
  it("keeps one plan's days out of another's reads and writes", async () => {
    const a = await planDay("iso-a");
    const b = await makePlan("iso-b");
    expect(await loadDay(b.deps, a.dayId)).toBeNull();
    expect(await deleteDay(b.deps, { dayId: a.dayId, expectedVersion: 1 })).toEqual({ ok: false, reason: "gone" });
    expect((await loadWeek(b.deps, "2032-03-01")).days).toEqual([]);
  });

  it("refuses a day past the plan's 120", async () => {
    const p = await makePlan("days");
    const start = Date.UTC(2033, 0, 1);
    const day = (i: number) => new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    await db.insert(schedules).values(Array.from({ length: MAX_PLAN_DAYS }, (_, i) => ({ planId: p.plan, day: day(i), createdByName: "Owner" })));
    const out = await createDay(p.deps, { day: day(MAX_PLAN_DAYS), blocksToo: false });
    expect(out).toMatchObject({ ok: false, reason: "refused" });
    expect(await db.select().from(schedules).where(eq(schedules.planId, p.plan))).toHaveLength(MAX_PLAN_DAYS);
  });

  it("refuses a block past the plan's 5,000", async () => {
    const p = await planDay("blocks");
    const [full] = await db.insert(schedules).values({ planId: p.plan, day: "2032-04-01", createdByName: "Owner" }).returning({ id: schedules.id });
    const [s] = await db.insert(scheduleSlots).values({ scheduleId: full.id, startsAt: 420, endsAt: 450 }).returning({ id: scheduleSlots.id });
    const rows = Array.from({ length: MAX_PLAN_BLOCKS }, () => ({ scheduleId: full.id, startSlotId: s.id, span: 1, label: "x" }));
    for (let i = 0; i < rows.length; i += 1000) await db.insert(scheduleBlocks).values(rows.slice(i, i + 1000));
    const slots = [slot(420)];
    const who = person(0);
    const out = await saveDay(p.deps, save(p.dayId, 1, { slots: { upserts: slots, deletes: [] }, people: { upserts: [who], deletes: [] }, blocks: { upserts: [block(slots[0].id, [who.id])], deletes: [] } }));
    expect(out).toMatchObject({ ok: false, reason: "refused" });
    expect((await loadDay(p.deps, p.dayId))?.blocks).toEqual([]);
  });
});
