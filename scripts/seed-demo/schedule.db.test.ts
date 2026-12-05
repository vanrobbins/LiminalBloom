// The demo's VM week against the dev database (0.8.2 spec §9): Mon-Fri with four times and a whole-team Connect each, two
// linked tasks, and a re-run that leaves the same week.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { scheduleBlockTasks, tasks } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { scheduleBlocks, scheduleCategories, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";

import { seedDemoSchedule } from "./schedule";
import { seedDemoTasks } from "./tasks";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const NOW = new Date("2026-12-03T17:00:00Z"); // a Thursday

describe("seedDemoSchedule", () => {
  it("makes Mon-Fri with four times and a whole-team Connect each, and links two demo tasks", async () => {
    const store = await makeStore("seed-schedule");
    await seedDemoTasks(store, "nobody@example.com", NOW);
    expect(await seedDemoSchedule(store, "nobody@example.com", NOW)).toBe(5);
    const days = await db.select().from(schedules).where(eq(schedules.storeId, store));
    expect(days.map((d) => d.day).sort()).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(await db.select().from(scheduleSlots).where(eq(scheduleSlots.storeId, store))).toHaveLength(20);
    const blocks = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.storeId, store));
    expect(blocks.filter((b) => b.wholeTeam && b.label === "Connect")).toHaveLength(5);
    expect(await db.select().from(scheduleBlockTasks).where(eq(scheduleBlockTasks.storeId, store))).toHaveLength(2);
    const [left] = await db.select().from(tasks).where(eq(tasks.title, "Count the stockroom bins"));
    expect(await db.select().from(scheduleBlockTasks).where(eq(scheduleBlockTasks.taskId, left.id))).toHaveLength(0);
  });

  it("is idempotent: a second run leaves one week and one set of colours", async () => {
    const store = await makeStore("seed-schedule-twice");
    await seedDemoTasks(store, "nobody@example.com", NOW);
    await seedDemoSchedule(store, "nobody@example.com", NOW);
    await seedDemoSchedule(store, "nobody@example.com", NOW);
    expect(await db.select().from(schedules).where(eq(schedules.storeId, store))).toHaveLength(5);
    expect(await db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, store))).toHaveLength(6);
  });
});
