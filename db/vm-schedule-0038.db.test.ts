// Migration 0038 against the dev database: the VM schedule tables (0.8.2 spec §4, §9 DB list). The checks, uniques, the
// deferrable slot start, composite store FKs, row-level security on all seven tables, the cascades, and the
// schedule.edit data step (read from the file). Postgres is the thing under test.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { roleDefinitions, scheduleBlockTasks, tasks } from "@/db/schema";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, schedules, scheduleSlots } from "@liminal-bloom/scheduler/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

let n = 0;
const day = () => `2031-01-${String(++n).padStart(2, "0")}`;
/** A store with a day, one 7:00–7:30 time, one person and one block, all written as the owner. */
async function setup(label: string) {
  const store = await makeStore(label);
  const [d] = await db.insert(schedules).values({ storeId: store, day: day(), createdByName: "Jo" }).returning({ id: schedules.id });
  const [slot] = await db.insert(scheduleSlots).values({ storeId: store, scheduleId: d.id, startsAt: 420, endsAt: 450 }).returning({ id: scheduleSlots.id });
  const [p] = await db.insert(schedulePeople).values({ storeId: store, scheduleId: d.id, name: "Sam", position: 0 }).returning({ id: schedulePeople.id });
  const [b] = await db.insert(scheduleBlocks).values({ storeId: store, scheduleId: d.id, startSlotId: slot.id, span: 1, label: "Connect" }).returning({ id: scheduleBlocks.id });
  return { store, day: d.id, slot: slot.id, person: p.id, block: b.id };
}
type S = Awaited<ReturnType<typeof setup>>;
const slot = (s: S, over: Partial<typeof scheduleSlots.$inferInsert> = {}) => db.insert(scheduleSlots).values({ storeId: s.store, scheduleId: s.day, startsAt: 480, endsAt: 510, ...over });
const person = (s: S, over: Partial<typeof schedulePeople.$inferInsert> = {}) => db.insert(schedulePeople).values({ storeId: s.store, scheduleId: s.day, name: "Jo", position: 1, ...over });
const block = (s: S, over: Partial<typeof scheduleBlocks.$inferInsert> = {}) => db.insert(scheduleBlocks).values({ storeId: s.store, scheduleId: s.day, startSlotId: s.slot, span: 1, label: "Set", ...over });
const category = (store: string, over: Partial<typeof scheduleCategories.$inferInsert> = {}) =>
  db.insert(scheduleCategories).values({ storeId: store, name: "Set", hue: 150, position: 0, ...over }).returning({ id: scheduleCategories.id });
const task = async (store: string) => (await db.insert(tasks).values({ storeId: store, title: "Reset", createdByName: "Jo" }).returning({ id: tasks.id }))[0].id;

describe("checks", () => {
  it("keeps times on 5-minute steps inside the day, ending after they start", async () => {
    const s = await setup("vm-slot");
    expect(await dbRefusal(slot(s, { startsAt: 487, endsAt: 510 }))).toMatch(/"schedule_slots_step"/);
    expect(await dbRefusal(slot(s, { startsAt: 600, endsAt: 600 }))).toMatch(/"schedule_slots_order"/);
    expect(await dbRefusal(slot(s, { startsAt: 600, endsAt: 590 }))).toMatch(/"schedule_slots_order"/);
    expect(await dbRefusal(slot(s, { startsAt: 1440, endsAt: 1440 }))).toMatch(/"schedule_slots_(starts_at|order)"/);
    expect(await dbRefusal(slot(s, { startsAt: 0, endsAt: 1445 }))).toMatch(/"schedule_slots_ends_at"/);
    expect(await dbRefusal(slot(s, { startsAt: -5, endsAt: 5 }))).toMatch(/"schedule_slots_starts_at"/);
    await slot(s, { startsAt: 1435, endsAt: 1440 });
  });

  it("keeps a block's span between 1 and 48 and its label and note short", async () => {
    const s = await setup("vm-block");
    expect(await dbRefusal(block(s, { span: 0 }))).toMatch(/"schedule_blocks_span"/);
    expect(await dbRefusal(block(s, { span: 49 }))).toMatch(/"schedule_blocks_span"/);
    expect(await dbRefusal(block(s, { label: "   " }))).toMatch(/"schedule_blocks_label"/);
    expect(await dbRefusal(block(s, { label: "x".repeat(61) }))).toMatch(/"schedule_blocks_label"/);
    expect(await dbRefusal(block(s, { note: "x".repeat(301) }))).toMatch(/"schedule_blocks_note"/);
    await block(s, { span: 48, label: "x".repeat(60), note: "x".repeat(300) });
  });

  it("keeps a person's name, role, arrival and position in range", async () => {
    const s = await setup("vm-person");
    expect(await dbRefusal(person(s, { name: "x".repeat(41) }))).toMatch(/"schedule_people_name"/);
    expect(await dbRefusal(person(s, { name: " " }))).toMatch(/"schedule_people_name"/);
    expect(await dbRefusal(person(s, { roleLabel: "x".repeat(31) }))).toMatch(/"schedule_people_role_label"/);
    expect(await dbRefusal(person(s, { arrivesAt: 481 }))).toMatch(/"schedule_people_arrives_at"/);
    expect(await dbRefusal(person(s, { arrivesAt: 1440 }))).toMatch(/"schedule_people_arrives_at"/);
    expect(await dbRefusal(person(s, { position: -1 }))).toMatch(/"schedule_people_position"/);
    await person(s, { name: "x".repeat(40), roleLabel: "x".repeat(30), arrivesAt: 480 });
  });

  it("keeps a colour's name 1 to 30 characters and its hue 0 to 359", async () => {
    const store = await makeStore("vm-cat");
    expect(await dbRefusal(category(store, { name: " " }))).toMatch(/"schedule_categories_name"/);
    expect(await dbRefusal(category(store, { name: "x".repeat(31) }))).toMatch(/"schedule_categories_name"/);
    expect(await dbRefusal(category(store, { hue: 360 }))).toMatch(/"schedule_categories_hue"/);
    expect(await dbRefusal(category(store, { position: -1 }))).toMatch(/"schedule_categories_position"/);
    await category(store, { hue: 359 });
  });

  it("caps priorities at 200 characters", async () => {
    const s = await setup("vm-prio");
    const set = (priorities: string) => db.update(schedules).set({ priorities }).where(eq(schedules.id, s.day));
    expect(await dbRefusal(set("x".repeat(201)))).toMatch(/"schedules_priorities"/);
    await set("x".repeat(200));
  });
});

describe("uniques", () => {
  it("allows one day per store date, one start per day, one member per day, one colour name per store", async () => {
    const s = await setup("vm-unique");
    const [{ day: date }] = await db.select({ day: schedules.day }).from(schedules).where(eq(schedules.id, s.day));
    expect(await dbRefusal(db.insert(schedules).values({ storeId: s.store, day: date, createdByName: "Jo" }))).toMatch(/"schedules_store_day"/);
    expect(await dbRefusal(slot(s, { startsAt: 420, endsAt: 435 }))).toMatch(/"schedule_slots_day_start"/);
    const { userId } = await makePerson(s.store, null);
    await person(s, { userId, name: "A" });
    expect(await dbRefusal(person(s, { userId, name: "B" }))).toMatch(/"schedule_people_day_user_unique"/);
    await person(s, { name: "Name only" });
    await person(s, { name: "Name only" });
    await category(s.store, { name: "Connect" });
    expect(await dbRefusal(category(s.store, { name: "CONNECT", position: 1 }))).toMatch(/"schedule_categories_store_name_unique"/);
  });

  it("checks the slot start at commit, so one save can swap two times", async () => {
    const s = await setup("vm-defer");
    const [b] = await slot(s, { startsAt: 450, endsAt: 480 }).returning({ id: scheduleSlots.id });
    await withStore(s.store, [
      db.update(scheduleSlots).set({ startsAt: 450, endsAt: 480 }).where(eq(scheduleSlots.id, s.slot)),
      db.update(scheduleSlots).set({ startsAt: 420, endsAt: 450 }).where(eq(scheduleSlots.id, b.id)),
    ]);
    const rows = await db.select({ id: scheduleSlots.id, startsAt: scheduleSlots.startsAt }).from(scheduleSlots).where(eq(scheduleSlots.scheduleId, s.day));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.startsAt]))).toEqual({ [s.slot]: 450, [b.id]: 420 });
    const clash = await dbRefusal(withStore(s.store, [db.update(scheduleSlots).set({ startsAt: 420, endsAt: 450 }).where(eq(scheduleSlots.id, s.slot))]));
    expect(clash).toMatch(/"schedule_slots_day_start"/);
  });
});

describe("store keys", () => {
  it("refuses a block pointing at another store's time, colour or day", async () => {
    const s = await setup("vm-fk");
    const o = await setup("vm-fk-other");
    expect(await dbRefusal(block(s, { startSlotId: o.slot }))).toMatch(/"schedule_blocks_start_fk"/);
    const [c] = await category(o.store);
    expect(await dbRefusal(block(s, { categoryId: c.id }))).toMatch(/"schedule_blocks_category_fk"/);
    expect(await dbRefusal(slot(s, { scheduleId: o.day }))).toMatch(/"schedule_slots_day_fk"/);
    expect(await dbRefusal(db.insert(scheduleBlockPeople).values({ storeId: s.store, blockId: s.block, personId: o.person }))).toMatch(/"schedule_block_people_person_fk"/);
    expect(await dbRefusal(db.insert(scheduleBlockTasks).values({ storeId: s.store, blockId: s.block, taskId: await task(o.store) }))).toMatch(/"schedule_block_tasks_task_fk"/);
  });

  it("refuses deleting a time a block still starts in", async () => {
    const s = await setup("vm-slot-fk");
    expect(await dbRefusal(db.delete(scheduleSlots).where(eq(scheduleSlots.id, s.slot)))).toMatch(/"schedule_blocks_start_fk"/);
  });
});

describe("row-level security and grants", () => {
  it("shows a store its own rows on all seven tables, and refuses writing another store's", async () => {
    const a = await setup("vm-rls-a");
    const b = await setup("vm-rls-b");
    for (const s of [a, b]) {
      await db.insert(scheduleBlockPeople).values({ storeId: s.store, blockId: s.block, personId: s.person });
      await db.insert(scheduleBlockTasks).values({ storeId: s.store, blockId: s.block, taskId: await task(s.store) });
      await category(s.store);
    }
    const tables = [schedules, scheduleCategories, scheduleSlots, schedulePeople, scheduleBlocks, scheduleBlockPeople, scheduleBlockTasks];
    const seen = await withStore(a.store, tables.map((t) => db.select({ storeId: t.storeId }).from(t)) as never);
    for (const rows of seen as { storeId: string }[][]) {
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.storeId === a.store)).toBe(true);
    }
    const refused = /row-level security/;
    expect(await dbRefusal(withStore(a.store, [db.insert(schedules).values({ storeId: b.store, day: day(), createdByName: "Jo" })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(scheduleCategories).values({ storeId: b.store, name: "X", hue: 1, position: 0 })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(scheduleSlots).values({ storeId: b.store, scheduleId: b.day, startsAt: 600, endsAt: 630 })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(schedulePeople).values({ storeId: b.store, scheduleId: b.day, name: "X", position: 5 })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(scheduleBlocks).values({ storeId: b.store, scheduleId: b.day, startSlotId: b.slot, span: 1, label: "X" })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(scheduleBlockPeople).values({ storeId: b.store, blockId: b.block, personId: b.person })]))).toMatch(refused);
    expect(await dbRefusal(withStore(a.store, [db.insert(scheduleBlockTasks).values({ storeId: b.store, blockId: b.block, taskId: await task(b.store) })]))).toMatch(refused);
  });

  it("lets a store update and delete its own rows and leaves another store's alone", async () => {
    const a = await setup("vm-rls-wa");
    const b = await setup("vm-rls-wb");
    await withStore(a.store, [db.update(schedules).set({ priorities: "Theirs" }).where(eq(schedules.id, b.day)), db.update(schedules).set({ priorities: "Mine" }).where(eq(schedules.id, a.day))]);
    expect((await db.select().from(schedules).where(eq(schedules.id, b.day)))[0].priorities).toBeNull();
    expect((await db.select().from(schedules).where(eq(schedules.id, a.day)))[0].priorities).toBe("Mine");
    await withStore(a.store, [db.delete(scheduleBlocks).where(eq(scheduleBlocks.id, b.block)), db.delete(scheduleBlocks).where(eq(scheduleBlocks.id, a.block))]);
    expect(await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, a.block))).toEqual([]);
    expect(await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, b.block))).toHaveLength(1);
  });
});

describe("cascades", () => {
  it("takes a day's children with it, and a block's people and task links with the block", async () => {
    const s = await setup("vm-cascade");
    const link = { storeId: s.store, blockId: s.block };
    await db.insert(scheduleBlockPeople).values({ ...link, personId: s.person });
    await db.insert(scheduleBlockTasks).values({ ...link, taskId: await task(s.store) });
    await db.delete(scheduleBlocks).where(eq(scheduleBlocks.id, s.block));
    expect(await db.select().from(scheduleBlockPeople).where(eq(scheduleBlockPeople.storeId, s.store))).toEqual([]);
    expect(await db.select().from(scheduleBlockTasks).where(eq(scheduleBlockTasks.storeId, s.store))).toEqual([]);
    const t = await setup("vm-cascade-day");
    await db.insert(scheduleBlockPeople).values({ storeId: t.store, blockId: t.block, personId: t.person });
    await db.delete(schedules).where(eq(schedules.id, t.day));
    for (const table of [scheduleSlots, schedulePeople, scheduleBlocks, scheduleBlockPeople]) {
      expect(await db.select().from(table).where(eq(table.storeId, t.store))).toEqual([]);
    }
  });

  it("deleting a task takes only its link", async () => {
    const s = await setup("vm-cascade-task");
    const taskId = await task(s.store);
    await db.insert(scheduleBlockTasks).values({ storeId: s.store, blockId: s.block, taskId });
    await db.delete(tasks).where(eq(tasks.id, taskId));
    expect(await db.select().from(scheduleBlockTasks).where(eq(scheduleBlockTasks.storeId, s.store))).toEqual([]);
    expect(await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, s.block))).toHaveLength(1);
  });

  it("sets only category_id to null when the colour goes", async () => {
    const s = await setup("vm-cascade-cat");
    const [c] = await category(s.store);
    await db.update(scheduleBlocks).set({ categoryId: c.id }).where(eq(scheduleBlocks.id, s.block));
    await db.delete(scheduleCategories).where(eq(scheduleCategories.id, c.id));
    const [row] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, s.block));
    expect(row.categoryId).toBeNull();
    expect(row.storeId).toBe(s.store);
  });

  it("nulls user_id when the account goes and keeps the name", async () => {
    const s = await setup("vm-cascade-user");
    const { userId } = await makePerson(s.store, null);
    const [p] = await person(s, { userId, name: "Sam Linked" }).returning({ id: schedulePeople.id });
    await db.delete(user).where(eq(user.id, userId));
    const [row] = await db.select().from(schedulePeople).where(eq(schedulePeople.id, p.id));
    expect(row.userId).toBeNull();
    expect(row.name).toBe("Sam Linked");
  });
});

describe("the schedule.edit data step", () => {
  const statement = () => {
    const found = readFileSync(resolve("db/migrations/0038_vm_schedule.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => s.includes('UPDATE "role_definitions"'));
    if (!found) throw new Error("The data step is not where this test expects it");
    return found.replace(/^(--.*\n)+/, "").replace(/;$/, "");
  };

  it("gives the built-in Store Manager, Assistant Manager and VM Manager the switch, no one else, and is a no-op twice", async () => {
    const store = await makeStore("vm-switch");
    await db.execute(sql`update role_definitions set switches = array_remove(switches, 'schedule.edit') where store_id = ${store}`);
    await db.insert(roleDefinitions).values({ storeId: store, name: "Floor Lead", rank: 350, switches: ["view"] });
    const run = () => db.execute(sql.raw(`${statement()} AND "store_id" = '${store}'`));
    await run();
    const holders = async () => {
      const rows = await db.select({ builtin: roleDefinitions.builtin, switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
      return rows.filter((r) => r.switches.includes("schedule.edit")).map((r) => r.builtin).sort();
    };
    expect(await holders()).toEqual(["assistant_manager", "store_manager", "vm_manager"]);
    await run();
    const rows = await db.select({ switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
    expect(rows.every((r) => r.switches.filter((s) => s === "schedule.edit").length <= 1)).toBe(true);
  });
});
