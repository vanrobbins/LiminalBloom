// The package's server functions against the dev database, through the app's withStore (row-level security on).
// Postgres, the version guard and the statement order are what is under test.

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";
import { createDay, deleteDay, loadDay, loadWeek, saveCategories, saveDay } from "@liminal-bloom/scheduler/server";
import type { Day } from "@liminal-bloom/scheduler/model";

import { testDeps } from "./test-deps";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const none = { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } };
const slot = (startsAt: number) => ({ id: randomUUID(), startsAt, endsAt: startsAt + 30 });
const person = (position: number, name = `P${position}`) => ({ id: randomUUID(), name, roleLabel: null, userId: null as string | null, arrivesAt: null, position });
const block = (startSlotId: string, personIds: string[], over = {}) => ({ id: randomUUID(), startSlotId, span: 1, label: "Set", note: null, categoryId: null, wholeTeam: false, personIds, ...over });
const save = (dayId: string, expectedVersion: number, over: object) => ({ dayId, expectedVersion, ...none, ...over });

/** A store with a day holding three times (7:00, 7:30, 8:00), two people and one block over the first two times. */
async function dayWithBlock(label: string) {
  const store = await makeStore(label);
  const t = testDeps(store);
  const made = await createDay(t.deps, { day: "2026-12-09", blocksToo: false });
  if (!made.ok) throw new Error("no day");
  const slots = [slot(420), slot(450), slot(480)];
  const people = [person(0), person(1)];
  const b = block(slots[0].id, [people[0].id], { span: 2 });
  const out = await saveDay(t.deps, save(made.dayId, 1, { slots: { upserts: slots, deletes: [] }, people: { upserts: people, deletes: [] }, blocks: { upserts: [b], deletes: [] } }));
  expect(out).toEqual({ ok: true, version: 2 });
  return { store, t, dayId: made.dayId, slots, people, b };
}

describe("createDay", () => {
  it("makes a blank day with the six colours, once", async () => {
    const store = await makeStore("sv-create");
    const { deps } = testDeps(store);
    const a = await createDay(deps, { day: "2026-12-09", blocksToo: false });
    expect(a).toMatchObject({ ok: true, version: 1 });
    expect((await db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, store))).map((c) => c.name).sort()).toEqual(["Break", "Connect", "Process", "Refold", "Set", "Support"]);
    await createDay(deps, { day: "2026-12-10", blocksToo: false });
    expect(await db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, store))).toHaveLength(6);
    expect((await loadDay(deps, (a as { dayId: string }).dayId))).toMatchObject({ day: "2026-12-09", version: 1, slots: [], people: [], blocks: [] });
  });

  it("answers exists, with the day's id, for a date that has one", async () => {
    const store = await makeStore("sv-exists");
    const { deps } = testDeps(store);
    const a = await createDay(deps, { day: "2026-12-09", blocksToo: false });
    expect(await createDay(deps, { day: "2026-12-09", blocksToo: false })).toEqual({ ok: false, reason: "exists", dayId: (a as { dayId: string }).dayId });
  });

  it("copies times and people, and blocks only when asked, never links", async () => {
    const s = await dayWithBlock("sv-copy");
    const times = await createDay(s.t.deps, { day: "2026-12-10", copyFrom: s.dayId, blocksToo: false });
    const full = await createDay(s.t.deps, { day: "2026-12-11", copyFrom: s.dayId, blocksToo: true });
    if (!times.ok || !full.ok) throw new Error("copy failed");
    const a = (await loadDay(s.t.deps, times.dayId)) as Day;
    const b = (await loadDay(s.t.deps, full.dayId)) as Day;
    expect(a.slots.map((x) => x.startsAt)).toEqual([420, 450, 480]);
    expect(a.people.map((p) => p.name)).toEqual(["P0", "P1"]);
    expect(a.blocks).toEqual([]);
    expect(a.slots.some((x) => s.slots.some((o) => o.id === x.id))).toBe(false);
    expect(b.blocks).toHaveLength(1);
    expect(b.blocks[0]).toMatchObject({ label: "Set", span: 2, startSlotId: b.slots[0].id, personIds: [b.people[0].id] });
  });

  it("refuses a copy source that is not in the store, and a store with another store's day", async () => {
    const s = await dayWithBlock("sv-copy-gone");
    const other = await makeStore("sv-copy-gone-b");
    expect(await createDay(testDeps(other).deps, { day: "2026-12-10", copyFrom: s.dayId, blocksToo: true })).toEqual({ ok: false, reason: "gone" });
  });
});

describe("saveDay", () => {
  it("saves a change and bumps the version", async () => {
    const s = await dayWithBlock("sv-happy");
    const day = (await loadDay(s.t.deps, s.dayId)) as Day;
    expect(day).toMatchObject({ version: 2 });
    expect(day.slots).toHaveLength(3);
    expect(day.blocks[0]).toMatchObject({ id: s.b.id, span: 2, personIds: [s.people[0].id] });
    const out = await saveDay(s.t.deps, save(s.dayId, 2, { priorities: "Flip Yoga", blocks: { upserts: [{ ...s.b, label: "Refold", personIds: [s.people[1].id] }], deletes: [] } }));
    expect(out).toEqual({ ok: true, version: 3 });
    const after = (await loadDay(s.t.deps, s.dayId)) as Day;
    expect(after.priorities).toBe("Flip Yoga");
    expect(after.blocks[0]).toMatchObject({ label: "Refold", personIds: [s.people[1].id] });
  });

  it("answers conflict with the current day when the version is stale, and writes nothing", async () => {
    const s = await dayWithBlock("sv-stale");
    const out = await saveDay(s.t.deps, save(s.dayId, 1, { priorities: "Late" }));
    expect(out).toMatchObject({ ok: false, reason: "conflict", day: { version: 2, priorities: null } });
  });

  it("canEdit false answers forbidden and runs no statement", async () => {
    const s = await dayWithBlock("sv-forbid");
    const t = testDeps(s.store, { canEdit: async () => false });
    for (const result of [
      await saveDay(t.deps, save(s.dayId, 2, { priorities: "x" })),
      await createDay(t.deps, { day: "2026-12-12", blocksToo: false }),
      await deleteDay(t.deps, { dayId: s.dayId, expectedVersion: 2 }),
      await saveCategories(t.deps, { upserts: [], deletes: [] }),
    ]) expect(result).toEqual({ ok: false, reason: "forbidden" });
    expect(t.run).not.toHaveBeenCalled();
    expect(t.check).not.toHaveBeenCalled();
    expect((await loadDay(s.t.deps, s.dayId))?.version).toBe(2);
  });

  it("refuses a day that breaks a rule, and writes nothing", async () => {
    const s = await dayWithBlock("sv-invalid");
    const clash = block(s.slots[1].id, [s.people[0].id]);
    const out = await saveDay(s.t.deps, save(s.dayId, 2, { blocks: { upserts: [clash], deletes: [] } }));
    expect(out).toMatchObject({ ok: false, reason: "invalid", issues: ["P0 is already in a block at 7:30 AM."] });
    expect((await loadDay(s.t.deps, s.dayId))?.version).toBe(2);
    expect(await saveDay(s.t.deps, { dayId: "nope" })).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("answers conflict when an insert reuses the primary key of another day's row", async () => {
    const s = await dayWithBlock("sv-pkey");
    const other = await createDay(s.t.deps, { day: "2026-12-10", blocksToo: false });
    if (!other.ok) throw new Error("no day");
    const out = await saveDay(s.t.deps, save(other.dayId, 1, { slots: { upserts: [{ id: s.slots[0].id, startsAt: 600, endsAt: 630 }], deletes: [] } }));
    expect(out).toMatchObject({ ok: false, reason: "conflict" });
    expect((await db.select().from(scheduleSlots).where(eq(scheduleSlots.id, s.slots[0].id)))[0].startsAt).toBe(420);
  });

  it("the version guard catches a save that landed between the read and the write", async () => {
    const s = await dayWithBlock("sv-guard");
    const member = await makePerson(s.store, null);
    const bump = async (ids: string[]) => {
      await db.update(schedules).set({ version: 3 }).where(eq(schedules.id, s.dayId));
      return new Map(ids.map((id) => [id, "Test person"]));
    };
    const t = testDeps(s.store, { members: { check: bump } });
    const out = await saveDay(t.deps, save(s.dayId, 2, { people: { upserts: [{ ...person(2), userId: member.userId }], deletes: [] } }));
    expect(out).toMatchObject({ ok: false, reason: "conflict", day: { version: 3 } });
    expect((await loadDay(s.t.deps, s.dayId))?.people).toHaveLength(2);
  });

  it("names a store member from the member, and refuses one who is not in the store", async () => {
    const s = await dayWithBlock("sv-member");
    const inside = await makePerson(s.store, null);
    const elsewhere = await makePerson(await makeStore("sv-member-b"), null);
    const added = { ...person(2, "typed by the browser"), userId: inside.userId };
    expect(await saveDay(s.t.deps, save(s.dayId, 2, { people: { upserts: [added], deletes: [] } }))).toEqual({ ok: true, version: 3 });
    expect((await db.select().from(schedulePeople).where(eq(schedulePeople.id, added.id)))[0]).toMatchObject({ name: "Test person", userId: inside.userId });
    const bad = { ...person(3), userId: elsewhere.userId };
    expect(await saveDay(s.t.deps, save(s.dayId, 3, { people: { upserts: [bad], deletes: [] } }))).toEqual({ ok: false, reason: "refused", message: "That person isn't in this store." });
  });

  it("deletes a time with blocks in it in one save: the block moves first, then the time goes", async () => {
    const s = await dayWithBlock("sv-order");
    const moved = { ...s.b, span: 1, startSlotId: s.slots[1].id, personIds: [s.people[1].id] };
    const out = await saveDay(s.t.deps, save(s.dayId, 2, { slots: { upserts: [], deletes: [s.slots[0].id] }, blocks: { upserts: [moved], deletes: [] } }));
    expect(out).toEqual({ ok: true, version: 3 });
    const day = (await loadDay(s.t.deps, s.dayId)) as Day;
    expect(day.slots.map((x) => x.startsAt)).toEqual([450, 480]);
    expect(day.blocks[0]).toMatchObject({ startSlotId: s.slots[1].id, span: 1, personIds: [s.people[1].id] });
  });

  it("retimes a chain of times in one save (the start unique is deferred), and deletes people and blocks with their rows", async () => {
    const s = await dayWithBlock("sv-chain");
    const swap = [{ id: s.slots[0].id, startsAt: 450, endsAt: 480 }, { id: s.slots[1].id, startsAt: 420, endsAt: 450 }];
    expect(await saveDay(s.t.deps, save(s.dayId, 2, { slots: { upserts: swap, deletes: [] } }))).toMatchObject({ ok: true });
    const gone = await saveDay(s.t.deps, save(s.dayId, 3, { blocks: { upserts: [], deletes: [s.b.id] }, people: { upserts: [], deletes: [s.people[0].id] } }));
    expect(gone).toMatchObject({ ok: true });
    expect(await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.scheduleId, s.dayId))).toEqual([]);
    expect(await db.select().from(scheduleBlockPeople).where(eq(scheduleBlockPeople.storeId, s.store))).toEqual([]);
  });
});

describe("deleteDay", () => {
  it("is guarded by the version, then deletes the day and what is in it", async () => {
    const s = await dayWithBlock("sv-delete");
    expect(await deleteDay(s.t.deps, { dayId: s.dayId, expectedVersion: 1 })).toMatchObject({ ok: false, reason: "conflict", day: { version: 2 } });
    expect(await deleteDay(s.t.deps, { dayId: s.dayId, expectedVersion: 2 })).toEqual({ ok: true });
    expect(await loadDay(s.t.deps, s.dayId)).toBeNull();
    expect(await db.select().from(scheduleSlots).where(eq(scheduleSlots.storeId, s.store))).toEqual([]);
    expect(await deleteDay(s.t.deps, { dayId: s.dayId, expectedVersion: 2 })).toEqual({ ok: false, reason: "gone" });
  });
});

describe("saveCategories", () => {
  const cat = (name: string, position: number, expectedVersion: number | null = null, id: string = randomUUID()) => ({ id, name, hue: 100, position, expectedVersion });

  it("adds, renames and deletes colours; a deleted colour leaves its blocks uncoloured", async () => {
    const s = await dayWithBlock("sv-cats");
    const [first] = await db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, s.store));
    await saveDay(s.t.deps, save(s.dayId, 2, { blocks: { upserts: [{ ...s.b, categoryId: first.id }], deletes: [] } }));
    const added = cat("Extra", 9);
    const out = await saveCategories(s.t.deps, { upserts: [added, cat("Renamed", 0, first.version, first.id)], deletes: [] });
    expect(out).toMatchObject({ ok: true });
    if (out.ok) expect(out.categories.find((c) => c.id === first.id)).toMatchObject({ name: "Renamed", version: 2 });
    const removed = await saveCategories(s.t.deps, { upserts: [], deletes: [{ id: first.id, expectedVersion: 2 }] });
    expect(removed).toMatchObject({ ok: true });
    expect(((await loadDay(s.t.deps, s.dayId)) as Day).blocks[0].categoryId).toBeNull();
  });

  it("answers conflict for a stale row and refuses a 25th colour", async () => {
    const s = await dayWithBlock("sv-cats-cap");
    const [first] = await db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, s.store));
    expect(await saveCategories(s.t.deps, { upserts: [cat("Late", 0, first.version + 4, first.id)], deletes: [] })).toMatchObject({ ok: false, reason: "conflict" });
    const many = Array.from({ length: 18 }, (_, i) => cat(`Colour ${i}`, 6 + i));
    expect(await saveCategories(s.t.deps, { upserts: many, deletes: [] })).toMatchObject({ ok: true });
    expect(await saveCategories(s.t.deps, { upserts: [cat("One too many", 24)], deletes: [] })).toEqual({ ok: false, reason: "refused", message: "A store keeps up to 24 colours." });
  });
});

describe("loadWeek", () => {
  it("reads the Monday-to-Sunday week and the colours", async () => {
    const s = await dayWithBlock("sv-week");
    await createDay(s.t.deps, { day: "2026-12-14", blocksToo: false });
    const week = await loadWeek(s.t.deps, "2026-12-13");
    expect(week.start).toBe("2026-12-07");
    expect(week.days.map((d) => d.day)).toEqual(["2026-12-09"]);
    expect(week.categories).toHaveLength(6);
    expect((await loadWeek(s.t.deps, "2026-12-14")).days.map((d) => d.day)).toEqual(["2026-12-14"]);
  });
});

describe("saveDay edge cases", () => {
  it("saves a block whose colour was deleted as uncoloured, not as a foreign key error", async () => {
    const s = await dayWithBlock("sv-gone-colour");
    const made = await saveCategories(s.t.deps, { upserts: [{ id: randomUUID(), name: "Temp", hue: 10, position: 9, expectedVersion: null }], deletes: [] });
    if (!made.ok) throw new Error("no colour");
    const temp = made.categories.find((c) => c.name === "Temp") as { id: string; version: number };
    await saveCategories(s.t.deps, { upserts: [], deletes: [{ id: temp.id, expectedVersion: temp.version }] });
    const out = await saveDay(s.t.deps, save(s.dayId, 2, { blocks: { upserts: [{ ...s.b, categoryId: temp.id, label: "Retitled" }], deletes: [] } }));
    expect(out).toEqual({ ok: true, version: 3 });
    expect(((await loadDay(s.t.deps, s.dayId)) as Day).blocks[0]).toMatchObject({ label: "Retitled", categoryId: null });
  });

  it("refuses a link change for a block that isn't on the day", async () => {
    const s = await dayWithBlock("sv-link-pin");
    const other = await createDay(s.t.deps, { day: "2026-12-10", blocksToo: false });
    if (!other.ok) throw new Error("no day");
    const stray = { blockId: s.b.id, taskId: randomUUID() };
    expect(await saveDay(s.t.deps, save(other.dayId, 1, { links: { adds: [], removes: [stray] } }))).toMatchObject({ ok: false, reason: "invalid" });
    expect(await saveDay(s.t.deps, save(other.dayId, 1, { links: { adds: [stray], removes: [] } }))).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("removes a member and adds them back in one save (people are deleted before they are inserted)", async () => {
    const s = await dayWithBlock("sv-readd");
    const m = await makePerson(s.store, null);
    const first = { ...person(2), userId: m.userId };
    await saveDay(s.t.deps, save(s.dayId, 2, { people: { upserts: [first], deletes: [] } }));
    const again = { ...person(2), userId: m.userId };
    const out = await saveDay(s.t.deps, save(s.dayId, 3, { people: { upserts: [again], deletes: [first.id] } }));
    expect(out).toEqual({ ok: true, version: 4 });
    expect(((await loadDay(s.t.deps, s.dayId)) as Day).people.map((p) => p.id)).toContain(again.id);
  });

  it("answers gone when the day is deleted between the read and the write", async () => {
    const s = await dayWithBlock("sv-vanish");
    let calls = 0;
    const run = (async (queries: Parameters<typeof s.t.deps.run>[0]) => {
      if (++calls === 2) await db.delete(schedules).where(eq(schedules.id, s.dayId));
      return s.t.deps.run(queries);
    }) as unknown as typeof s.t.deps.run;
    const t = { deps: { ...s.t.deps, run } };
    expect(await saveDay(t.deps, save(s.dayId, 2, { priorities: "x" }))).toEqual({ ok: false, reason: "gone" });
  });
});
