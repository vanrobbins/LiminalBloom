import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { scheduleBlockTasks } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";
import { createDay, loadDay, saveDay } from "@liminal-bloom/scheduler/server";

import { SCHEDULE_WORDS } from "./words";
import { scheduleLinks, scheduleTasks } from "./task-source";
import { addTask, leadStore } from "./test-schedule";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const done = { state: "complete" as const, completedAt: new Date(), completedByName: "Sam" };
const none = { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } };

describe("scheduleLinks.check", () => {
  it("accepts open tasks of this store; refuses another store's task, a completed one, and an unknown id", async () => {
    const s = await leadStore("ts-check");
    const other = await leadStore("ts-check-b");
    const open = await addTask(s.store);
    const finished = await addTask(s.store, done);
    const foreign = await addTask(other.store);
    const links = scheduleLinks(s.store);
    expect(await links.check([])).toBe(true);
    expect(await links.check([open, open])).toBe(true);
    expect(await links.check([open, foreign])).toBe(false);
    expect(await links.check([finished])).toBe(false);
    expect(await links.check([randomUUID()])).toBe(false);
  });
});

describe("links through a save", () => {
  it("adds and removes a link in the day's batch, and copying a day never copies links", async () => {
    const s = await leadStore("ts-save");
    const task = await addTask(s.store);
    const made = await createDay(s.deps, { day: "2026-12-09", blocksToo: false });
    if (!made.ok) throw new Error("no day");
    const slot = { id: randomUUID(), startsAt: 420, endsAt: 450 };
    const block = { id: randomUUID(), startSlotId: slot.id, span: 1, label: "Set", note: null, categoryId: null, wholeTeam: true, personIds: [] };
    const base = { dayId: made.dayId, ...none };
    const added = await saveDay(s.deps, { ...base, expectedVersion: 1, slots: { upserts: [slot], deletes: [] }, blocks: { upserts: [block], deletes: [] }, links: { adds: [{ blockId: block.id, taskId: task }], removes: [] } });
    expect(added).toEqual({ ok: true, version: 2 });
    expect((await loadDay(s.deps, made.dayId))?.links).toEqual([{ blockId: block.id, taskId: task }]);
    const copy = await createDay(s.deps, { day: "2026-12-10", copyFrom: made.dayId, blocksToo: true });
    if (!copy.ok) throw new Error("no copy");
    expect((await loadDay(s.deps, copy.dayId))?.links).toEqual([]);
    const removed = await saveDay(s.deps, { ...base, expectedVersion: 2, links: { adds: [], removes: [{ blockId: block.id, taskId: task }] } });
    expect(removed).toEqual({ ok: true, version: 3 });
    expect(await db.select().from(scheduleBlockTasks).where(and(eq(scheduleBlockTasks.storeId, s.store), eq(scheduleBlockTasks.taskId, task)))).toEqual([]);
  });

  it("refuses a task of another store, and writes nothing", async () => {
    const s = await leadStore("ts-save-foreign");
    const other = await leadStore("ts-save-foreign-b");
    const foreign = await addTask(other.store);
    const made = await createDay(s.deps, { day: "2026-12-09", blocksToo: false });
    if (!made.ok) throw new Error("no day");
    const slot = { id: randomUUID(), startsAt: 420, endsAt: 450 };
    const block = { id: randomUUID(), startSlotId: slot.id, span: 1, label: "Set", note: null, categoryId: null, wholeTeam: true, personIds: [] };
    const out = await saveDay(s.deps, { dayId: made.dayId, ...none, expectedVersion: 1, slots: { upserts: [slot], deletes: [] }, blocks: { upserts: [block], deletes: [] }, links: { adds: [{ blockId: block.id, taskId: foreign }], removes: [] } });
    expect(out).toEqual({ ok: false, reason: "refused", message: SCHEDULE_WORDS.noTask });
    expect((await loadDay(s.deps, made.dayId))?.version).toBe(1);
  });
});

describe("scheduleTasks", () => {
  it("lists open tasks, and completed ones only when a block this week links them", async () => {
    const s = await leadStore("ts-list");
    const open = await addTask(s.store, { title: "Open one", dueDate: "2026-12-05" });
    const linked = await addTask(s.store, { title: "Done and linked", ...done });
    const unlinked = await addTask(s.store, { title: "Done, not linked", ...done });
    const rows = await scheduleTasks(s.store, "2026-12-08", [linked]);
    expect(rows.map((r) => r.id)).toEqual([open, linked]);
    expect(rows[0]).toMatchObject({ title: "Open one", status: "overdue", dueDate: "2026-12-05", assigneeName: null, forText: null });
    expect(rows[1].status).toBe("complete");
    expect(rows.some((r) => r.id === unlinked)).toBe(false);
    expect((await scheduleTasks(s.store, "2026-12-08", [])).map((r) => r.id)).toEqual([open]);
  });
});
