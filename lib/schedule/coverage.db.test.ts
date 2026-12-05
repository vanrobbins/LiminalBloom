import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planograms, tasks } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { dropStores } from "@/lib/products/test-stores";

import { coverage } from "./coverage";
import { addTask, dayWithBlock, leadStore } from "./test-schedule";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const TODAY = "2026-12-08";
const done = { state: "complete" as const, completedAt: new Date(), completedByName: "Sam" };
const titles = async (store: string) => (await coverage(store, TODAY)).tasks.map((t) => t.title);

describe("tasks", () => {
  it("lists an open task due soon with no block, overdue first, with who it is for", async () => {
    const s = await leadStore("cv-list");
    await addTask(s.store, { title: "Due tomorrow", dueDate: "2026-12-09", assignedTo: s.lead.id, assignedToName: "Vic Lead" });
    await addTask(s.store, { title: "Overdue", dueDate: "2026-12-03" });
    const out = await coverage(s.store, TODAY);
    expect(out.tasks).toEqual([
      expect.objectContaining({ title: "Overdue", dueDate: "2026-12-03", assignee: "Unassigned" }),
      expect.objectContaining({ title: "Due tomorrow", dueDate: "2026-12-09", assignee: "Vic Lead" }),
    ]);
  });

  it("does not list a task a block covers on or before its due day, but does for a block after it", async () => {
    const s = await leadStore("cv-blocks");
    const onDay = await addTask(s.store, { title: "On the due day", dueDate: "2026-12-10" });
    const before = await addTask(s.store, { title: "Day before", dueDate: "2026-12-10" });
    const after = await addTask(s.store, { title: "Block after", dueDate: "2026-12-10" });
    await dayWithBlock(s.store, "2026-12-10", onDay);
    await dayWithBlock(s.store, "2026-12-09", before);
    await dayWithBlock(s.store, "2026-12-11", after);
    expect(await titles(s.store)).toEqual(["Block after"]);
  });

  it("leaves out completed tasks, undated ones and those due beyond two weeks; keeps the 14th day", async () => {
    const s = await leadStore("cv-window");
    await addTask(s.store, { title: "Complete", dueDate: "2026-12-09", ...done });
    await addTask(s.store, { title: "No date" });
    await addTask(s.store, { title: "Far", dueDate: "2026-12-23" });
    await addTask(s.store, { title: "Edge", dueDate: "2026-12-22" });
    expect(await titles(s.store)).toEqual(["Edge"]);
  });

  it("is the store's own: another store's tasks and blocks do not count", async () => {
    const s = await leadStore("cv-store");
    const other = await leadStore("cv-store-b");
    await addTask(other.store, { title: "Theirs", dueDate: "2026-12-09" });
    expect(await titles(s.store)).toEqual([]);
  });
});

describe("planograms", () => {
  it("lists a planogram due soon with nothing set and no open task, and drops it once a task or the floor covers it", async () => {
    const s = await storeWithPlanogram("cv-plan");
    await db.update(planograms).set({ dueDate: "2026-12-12" }).where(eq(planograms.id, s.planogramId));
    expect((await coverage(s.store, TODAY)).planograms).toEqual([expect.objectContaining({ planogramId: s.planogramId, fixtureId: s.f.fixtureId, dueDate: "2026-12-12" })]);
    const task = await addTask(s.store, { title: "Reset", planogramId: s.planogramId });
    expect((await coverage(s.store, TODAY)).planograms).toEqual([]);
    await db.update(tasks).set(done).where(eq(tasks.id, task));
    expect((await coverage(s.store, TODAY)).planograms).toHaveLength(1);
    await db.update(planograms).set({ publishedVersion: 1, floorSetVersion: 1, floorSetAt: new Date(), floorSetByName: "Sam" }).where(eq(planograms.id, s.planogramId));
    expect((await coverage(s.store, TODAY)).planograms).toEqual([]);
    await db.update(planograms).set({ publishedVersion: 2 }).where(eq(planograms.id, s.planogramId));
    expect((await coverage(s.store, TODAY)).planograms).toHaveLength(1);
  });
});
