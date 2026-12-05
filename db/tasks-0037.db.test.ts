// Migration 0037 against the dev database: tasks and the set-on-the-floor columns (0.8.1 spec §3). The checks, row-level
// security, the cascades, and the tasks.manage data step (read from the file). Postgres is the thing under test.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { planogramAdjustments, planograms, roleDefinitions, tasks } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { addAdjustment, storeWithPlanogram, type AdjustSetup } from "@/lib/planograms/test-adjustments";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const task = (s: AdjustSetup, over: Partial<typeof tasks.$inferInsert> = {}) => ({ storeId: s.store, title: "Reset the front table", createdByName: "Jo", ...over });
const add = async (s: AdjustSetup, over: Partial<typeof tasks.$inferInsert> = {}) => (await db.insert(tasks).values(task(s, over)).returning({ id: tasks.id }))[0].id;
const done = { state: "complete" as const, completedAt: new Date(), completedByName: "Sam" };

describe("checks", () => {
  it("keeps the title between 1 and 120 characters after trimming", async () => {
    const s = await storeWithPlanogram("tk-title");
    const check = /"tasks_title"/;
    expect(await dbRefusal(add(s, { title: "   " }))).toMatch(check);
    expect(await dbRefusal(add(s, { title: "x".repeat(121) }))).toMatch(check);
    await add(s, { title: "x".repeat(120) });
  });

  it("caps the note at 500 characters", async () => {
    const s = await storeWithPlanogram("tk-note");
    expect(await dbRefusal(add(s, { note: "x".repeat(501) }))).toMatch(/"tasks_note"/);
    await add(s, { note: "x".repeat(500) });
  });

  it("refuses an adjustment link without a planogram", async () => {
    const s = await storeWithPlanogram("tk-adjlink");
    const adjustmentId = await addAdjustment(s);
    expect(await dbRefusal(add(s, { adjustmentId }))).toMatch(/"tasks_adjustment_link"/);
    await add(s, { adjustmentId, planogramId: s.planogramId });
  });

  it("refuses an assignee without a copied name", async () => {
    const s = await storeWithPlanogram("tk-assignee");
    const { userId } = await makePerson(s.store, null);
    expect(await dbRefusal(add(s, { assignedTo: userId }))).toMatch(/"tasks_assignee_name"/);
    await add(s, { assignedTo: userId, assignedToName: "Test person" });
  });

  it("ties complete to completed_at, and a completion to a name", async () => {
    const s = await storeWithPlanogram("tk-complete");
    expect(await dbRefusal(add(s, { state: "complete" }))).toMatch(/"tasks_completed"/);
    expect(await dbRefusal(add(s, { completedAt: new Date() }))).toMatch(/"tasks_completed"/);
    expect(await dbRefusal(add(s, { state: "complete", completedAt: new Date() }))).toMatch(/"tasks_completed_name"/);
    await add(s, done);
  });

  it("wants started_at on an in-progress task", async () => {
    const s = await storeWithPlanogram("tk-started");
    expect(await dbRefusal(add(s, { state: "in_progress" }))).toMatch(/"tasks_started"/);
    await add(s, { state: "in_progress", startedAt: new Date() });
  });

  it("allows set_version only on a completed task linked to a planogram", async () => {
    const s = await storeWithPlanogram("tk-setversion");
    const check = /"tasks_set_version"/;
    expect(await dbRefusal(add(s, { planogramId: s.planogramId, setVersion: 1 }))).toMatch(check);
    expect(await dbRefusal(add(s, { ...done, setVersion: 1 }))).toMatch(check);
    expect(await dbRefusal(add(s, { ...done, planogramId: s.planogramId, setVersion: 0 }))).toMatch(check);
    await add(s, { ...done, planogramId: s.planogramId, setVersion: 1 });
  });

  it("refuses a planogram or adjustment of another store", async () => {
    const s = await storeWithPlanogram("tk-fk");
    const other = await storeWithPlanogram("tk-fk-other");
    expect(await dbRefusal(add(s, { planogramId: other.planogramId }))).toMatch(/"tasks_planogram_fk"/);
    expect(await dbRefusal(add(s, { planogramId: s.planogramId, adjustmentId: await addAdjustment(other) }))).toMatch(/"tasks_adjustment_fk"/);
  });
});

describe("the set-on-the-floor columns", () => {
  it("takes all three planogram columns or none, and a number of 1 or more", async () => {
    const s = await storeWithPlanogram("tk-floor-plan");
    const set = (v: Partial<typeof planograms.$inferInsert>) => db.update(planograms).set(v).where(eq(planograms.id, s.planogramId));
    const check = /"planograms_floor_set"/;
    expect(await dbRefusal(set({ floorSetVersion: 1 }))).toMatch(check);
    expect(await dbRefusal(set({ floorSetAt: new Date(), floorSetByName: "Sam" }))).toMatch(check);
    expect(await dbRefusal(set({ floorSetVersion: 0, floorSetAt: new Date(), floorSetByName: "Sam" }))).toMatch(check);
    await set({ floorSetVersion: 2, floorSetAt: new Date(), floorSetByName: "Sam" });
  });

  it("takes both adjustment columns or none, and never on a draft", async () => {
    const s = await storeWithPlanogram("tk-floor-adj");
    const id = await addAdjustment(s);
    const set = (v: Partial<typeof planogramAdjustments.$inferInsert>) => db.update(planogramAdjustments).set(v).where(eq(planogramAdjustments.id, id));
    const check = /"planogram_adjustments_floor_set"/;
    expect(await dbRefusal(set({ floorSetAt: new Date() }))).toMatch(check);
    expect(await dbRefusal(set({ floorSetAt: new Date(), floorSetByName: "Sam" }))).toMatch(check);
    await set({ state: "published", publishedAt: new Date(), floorSetAt: new Date(), floorSetByName: "Sam" });
  });
});

describe("row-level security and grants", () => {
  it("shows a store its own tasks only, and refuses writing another store's", async () => {
    const a = await storeWithPlanogram("tk-rls-a");
    const b = await storeWithPlanogram("tk-rls-b");
    await add(a);
    await add(b);
    const [rows] = await withStore(a.store, [db.select().from(tasks)]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.storeId === a.store)).toBe(true);
    expect(await dbRefusal(withStore(a.store, [db.insert(tasks).values(task(b))]))).toMatch(/row-level security/);
  });

  it("lets a store update and delete its own tasks and leaves another store's alone", async () => {
    const a = await storeWithPlanogram("tk-rls-wa");
    const b = await storeWithPlanogram("tk-rls-wb");
    const idA = await add(a);
    const idB = await add(b);
    await withStore(a.store, [db.update(tasks).set({ title: "Changed" }).where(eq(tasks.id, idB)), db.update(tasks).set({ title: "Mine" }).where(eq(tasks.id, idA))]);
    expect((await db.select().from(tasks).where(eq(tasks.id, idB)))[0].title).toBe("Reset the front table");
    expect((await db.select().from(tasks).where(eq(tasks.id, idA)))[0].title).toBe("Mine");
    await withStore(a.store, [db.delete(tasks).where(eq(tasks.id, idB)), db.delete(tasks).where(eq(tasks.id, idA))]);
    expect(await db.select().from(tasks).where(eq(tasks.id, idA))).toEqual([]);
    expect(await db.select().from(tasks).where(eq(tasks.id, idB))).toHaveLength(1);
  });
});

describe("cascades", () => {
  it("takes a planogram's tasks with it", async () => {
    const s = await storeWithPlanogram("tk-cascade-plan");
    await add(s, { planogramId: s.planogramId });
    await add(s);
    await db.delete(planograms).where(eq(planograms.id, s.planogramId));
    expect((await db.select().from(tasks).where(eq(tasks.storeId, s.store))).map((t) => t.planogramId)).toEqual([null]);
  });

  it("sets only adjustment_id to null when the adjustment goes", async () => {
    const s = await storeWithPlanogram("tk-cascade-adj");
    const adjustmentId = await addAdjustment(s);
    const id = await add(s, { planogramId: s.planogramId, adjustmentId });
    await db.delete(planogramAdjustments).where(eq(planogramAdjustments.id, adjustmentId));
    const [row] = await db.select().from(tasks).where(eq(tasks.id, id));
    expect(row.adjustmentId).toBeNull();
    expect(row.planogramId).toBe(s.planogramId);
    expect(row.storeId).toBe(s.store);
  });

  it("nulls assigned_to when the account goes and keeps the name", async () => {
    const s = await storeWithPlanogram("tk-cascade-user");
    const { userId } = await makePerson(s.store, null);
    const id = await add(s, { assignedTo: userId, assignedToName: "Test person" });
    await db.delete(user).where(eq(user.id, userId));
    const [row] = await db.select().from(tasks).where(eq(tasks.id, id));
    expect(row.assignedTo).toBeNull();
    expect(row.assignedToName).toBe("Test person");
  });
});

describe("the tasks.manage data step", () => {
  const statement = () => {
    const found = readFileSync(resolve("db/migrations/0037_tasks.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => s.includes('UPDATE "role_definitions"'));
    if (!found) throw new Error("The data step is not where this test expects it");
    return found.replace(/^(--.*\n)+/, "").replace(/;$/, "");
  };

  it("gives the built-in Store Manager, Assistant Manager and VM Manager the switch, no one else, and is a no-op twice", async () => {
    const store = await makeStore("tk-switch");
    await db.execute(sql`update role_definitions set switches = array_remove(switches, 'tasks.manage') where store_id = ${store}`);
    await db.insert(roleDefinitions).values({ storeId: store, name: "Floor Lead", rank: 350, switches: ["view"] });
    const run = () => db.execute(sql.raw(`${statement()} AND "store_id" = '${store}'`));
    await run();
    const holders = async () => {
      const rows = await db.select({ builtin: roleDefinitions.builtin, switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
      return rows.filter((r) => r.switches.includes("tasks.manage")).map((r) => r.builtin).sort();
    };
    expect(await holders()).toEqual(["assistant_manager", "store_manager", "vm_manager"]);
    await run();
    const rows = await db.select({ switches: roleDefinitions.switches }).from(roleDefinitions).where(eq(roleDefinitions.storeId, store));
    expect(rows.every((r) => r.switches.filter((s) => s === "tasks.manage").length <= 1)).toBe(true);
  });
});
