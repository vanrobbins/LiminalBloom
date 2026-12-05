// The demo's six tasks against the dev database (0.8.1 spec §8): their shapes, and that a re-run leaves seven.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramAdjustments, planograms, tasks } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { addFixture } from "@/lib/planograms/test-planograms";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { taskStatus } from "@/lib/tasks/status";

import { seedDemoTasks } from "./tasks";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const NOW = new Date("2026-12-03T17:00:00Z");

async function demoStore(label: string) {
  const store = await makeStore(label);
  await addFixture(store, { name: "Front table" });
  await addFixture(store, { name: "Wall bay 2" });
  return store;
}

describe("seedDemoTasks", () => {
  it("makes seven tasks: one overdue, one in progress, one complete with a floor mark, one unassigned, one on a Quick Adjust, one plain, one unscheduled", async () => {
    const store = await demoStore("seed-tasks");
    expect(await seedDemoTasks(store, "nobody@example.com", NOW)).toBe(7);
    const rows = await db.select().from(tasks).where(eq(tasks.storeId, store));
    expect(rows).toHaveLength(7);
    const today = "2026-12-03";
    const statuses = rows.map((r) => taskStatus({ state: r.state, dueDate: r.dueDate }, today));
    expect(statuses.filter((s) => s === "overdue")).toHaveLength(1);
    expect(statuses.filter((s) => s === "in_progress")).toHaveLength(1);
    expect(statuses.filter((s) => s === "complete")).toHaveLength(1);
    expect(rows.filter((r) => r.state !== "complete" && r.title === "Count the stockroom bins" && r.assignedTo === null)).toHaveLength(1);
    expect(rows.filter((r) => r.adjustmentId !== null)).toHaveLength(1);
    expect(rows.filter((r) => r.planogramId === null)).toHaveLength(4);
    const done = rows.find((r) => r.state === "complete")!;
    expect(done.setVersion).toBe(1);
    const [marked] = await db.select().from(planograms).where(eq(planograms.id, done.planogramId!));
    expect(marked).toMatchObject({ publishedVersion: 1, floorSetVersion: 1 });
  });

  it("is idempotent: a second run replaces the tasks and leaves one Quick Adjust", async () => {
    const store = await demoStore("seed-tasks-twice");
    await seedDemoTasks(store, "nobody@example.com", NOW);
    await seedDemoTasks(store, "nobody@example.com", NOW);
    expect(await db.select().from(tasks).where(eq(tasks.storeId, store))).toHaveLength(7);
    expect(await db.select().from(planogramAdjustments).where(eq(planogramAdjustments.storeId, store))).toHaveLength(1);
    expect(await db.select().from(planograms).where(eq(planograms.storeId, store))).toHaveLength(2);
  });
});
