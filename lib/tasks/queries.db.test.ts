import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { member } from "@/db/auth-schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { completeTask } from "./complete";
import { storeMembers } from "./members";
import { openTasksFor, storeTasks, taskById, taskSource, yourTasks } from "./queries";
import { addTask, adjustmentIn, assigned, publish, taskStore } from "./test-tasks";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const TODAY = "2026-12-03";
const titles = (rows: { title: string }[]) => rows.map((r) => r.title);

describe("yourTasks", () => {
  it("lists the viewer's open tasks in order, and their completed ones apart", async () => {
    const s = await taskStore("tq-yours");
    await addTask(s, { ...assigned(s.worker), title: "Later", dueDate: "2026-12-20" });
    await addTask(s, { ...assigned(s.worker), title: "Late", dueDate: "2026-12-01" });
    await addTask(s, { ...assigned(s.worker), title: "Done", state: "complete", completedAt: new Date(), completedByName: "Wes Worker" });
    await addTask(s, { ...assigned(s.other), title: "Not mine" });
    await addTask(s, { title: "Nobody's" });
    const { open, completed } = await yourTasks(s.store, s.worker.id, TODAY);
    expect(titles(open)).toEqual(["Late", "Later"]);
    expect(titles(completed)).toEqual(["Done"]);
  });
});

describe("storeTasks", () => {
  it("filters open, overdue, unassigned and complete", async () => {
    const s = await taskStore("tq-filters");
    await addTask(s, { ...assigned(s.worker), title: "Overdue", dueDate: "2026-12-02" });
    await addTask(s, { ...assigned(s.worker), title: "Due today", dueDate: TODAY });
    await addTask(s, { title: "Unassigned" });
    await addTask(s, { ...assigned(s.other), title: "Started", state: "in_progress", startedAt: new Date() });
    await addTask(s, { ...assigned(s.worker), title: "Done", state: "complete", completedAt: new Date(), completedByName: "Wes" });
    expect(titles(await storeTasks(s.store, "open", TODAY))).toEqual(["Overdue", "Started", "Due today", "Unassigned"]);
    expect(titles(await storeTasks(s.store, "overdue", TODAY))).toEqual(["Overdue"]);
    expect(titles(await storeTasks(s.store, "unassigned", TODAY))).toEqual(["Unassigned"]);
    expect(titles(await storeTasks(s.store, "complete", TODAY))).toEqual(["Done"]);
  });

  it("reads a task whose assignee left the store as unassigned, with the name kept", async () => {
    const s = await taskStore("tq-left");
    await addTask(s, { ...assigned(s.worker), title: "Orphan" });
    await db.delete(member).where(eq(member.userId, s.worker.id));
    const [row] = await storeTasks(s.store, "unassigned", TODAY);
    expect(row).toMatchObject({ title: "Orphan", leftStore: true, assigneeName: "Wes Worker" });
    expect((await storeMembers(s.store)).map((m) => m.userId)).not.toContain(s.worker.id);
  });

  it("narrows to one planogram's tasks by its fixture", async () => {
    const s = await taskStore("tq-fixture");
    await addTask(s, { title: "On the table", planogramId: s.planogramId });
    await addTask(s, { title: "Plain" });
    expect(titles(await storeTasks(s.store, "open", TODAY, s.f.fixtureId))).toEqual(["On the table"]);
    expect(titles(await storeTasks(s.store, "open", TODAY, crypto.randomUUID()))).toEqual([]);
  });

  it("never shows another store's tasks", async () => {
    const a = await taskStore("tq-iso-a");
    const b = await taskStore("tq-iso-b");
    const other = await addTask(b, { title: "Theirs" });
    await addTask(a, { title: "Ours" });
    expect(titles(await storeTasks(a.store, "open", TODAY))).toEqual(["Ours"]);
    expect(await taskById(a.store, other)).toBeNull();
  });
});

describe("taskById and openTasksFor", () => {
  it("joins the planogram's name and the floor: not set, then set, then not set after a newer publish", async () => {
    const s = await taskStore("tq-floor");
    await publish(s, 1);
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
    expect((await taskById(s.store, id))?.floor).toEqual({ kind: "planogram", published: 1, set: null });
    expect((await taskById(s.store, id))?.fixtureName).toBe("Front table 1");
    await completeTask(s.store, s.worker, id);
    expect((await taskById(s.store, id))?.floor).toMatchObject({ kind: "planogram", published: 1, set: { by: "Wes Worker" } });
    await publish(s, 2);
    expect((await taskById(s.store, id))?.floor).toEqual({ kind: "planogram", published: 2, set: null });
  });

  it("describes a linked Quick Adjust by its state, and lists a planogram's open tasks (its Quick Adjusts' too)", async () => {
    const s = await taskStore("tq-adj");
    await publish(s, 1);
    const adjustmentId = await adjustmentIn(s, "published");
    const onAdjust = await addTask(s, { title: "Adjust", planogramId: s.planogramId, adjustmentId });
    await addTask(s, { title: "On planogram", planogramId: s.planogramId });
    await addTask(s, { title: "Done", planogramId: s.planogramId, state: "complete", completedAt: new Date(), completedByName: "Wes" });
    await addTask(s, { title: "Plain" });
    expect((await taskById(s.store, onAdjust))?.floor).toEqual({ kind: "adjustment", state: "published", set: null });
    expect(titles(await openTasksFor(s.store, s.planogramId, TODAY)).sort()).toEqual(["Adjust", "On planogram"]);
  });
});

describe("taskSource", () => {
  it("gives the scheduler every open task as id, title, assignee, due date and state", async () => {
    const s = await taskStore("tq-source");
    const id = await addTask(s, { ...assigned(s.worker), dueDate: "2026-12-05" });
    await addTask(s, { title: "Done", state: "complete", completedAt: new Date(), completedByName: "Wes" });
    expect(await taskSource(s.store)).toEqual([{ id, title: "Reset the front table", assigneeId: s.worker.id, assigneeName: "Wes Worker", dueDate: "2026-12-05", state: "not_started" }]);
  });
});
