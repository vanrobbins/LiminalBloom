import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { member } from "@/db/auth-schema";
import { planogramAdjustments, tasks } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { addAdjustment, storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { dropStores } from "@/lib/products/test-stores";

import { completeTask } from "./complete";
import type { TaskInput } from "./schemas";
import { addTask, adjustmentIn, assigned, publish, taskRow, taskStore } from "./test-tasks";
import { createTask, deleteTask, startTask, updateTask } from "./write";
import { TASK_WORDS } from "./words";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const input = (over: Partial<TaskInput> = {}): TaskInput => ({ title: "Reset the front table", note: null, link: null, assigneeId: null, dueDate: null, ...over });
const one = async (store: string) => (await db.select().from(tasks).where(eq(tasks.storeId, store)))[0];

describe("createTask", () => {
  it("saves a task with the creator, the assignee's copied name, the link and the date", async () => {
    const s = await taskStore("tw-create");
    const out = await createTask(s.store, s.manager, input({ note: "By Friday", assigneeId: s.worker.id, dueDate: "2026-12-05", link: { planogramId: s.planogramId, adjustmentId: null } }));
    expect(out.status).toBe("saved");
    const row = await one(s.store);
    expect(row).toMatchObject({ title: "Reset the front table", note: "By Friday", assignedTo: s.worker.id, assignedToName: "Wes Worker", dueDate: "2026-12-05", planogramId: s.planogramId, state: "not_started", createdBy: s.manager.id, createdByName: "Mia Manager", version: 1 });
  });

  it("refuses an actor who does not manage tasks", async () => {
    const s = await taskStore("tw-create-no");
    expect(await createTask(s.store, s.worker, input())).toEqual({ status: "refused", message: TASK_WORDS.cantCreate });
    expect(await db.select().from(tasks).where(eq(tasks.storeId, s.store))).toEqual([]);
  });

  it("refuses an assignee who is not in the store", async () => {
    const s = await taskStore("tw-create-assignee");
    const elsewhere = await taskStore("tw-create-assignee-b");
    expect(await createTask(s.store, s.manager, input({ assigneeId: elsewhere.worker.id }))).toEqual({ status: "refused", message: TASK_WORDS.notInStore });
    expect(await createTask(s.store, s.manager, input({ assigneeId: "no-such-user" }))).toEqual({ status: "refused", message: TASK_WORDS.notInStore });
  });

  it("refuses a planogram or Quick Adjust of another store, or of another planogram, in words", async () => {
    const s = await taskStore("tw-create-link");
    const other = await storeWithPlanogram("tw-create-link-b");
    expect(await createTask(s.store, s.manager, input({ link: { planogramId: other.planogramId, adjustmentId: null } }))).toEqual({ status: "refused", message: TASK_WORDS.linkGone });
    expect(await createTask(s.store, s.manager, input({ link: { planogramId: s.planogramId, adjustmentId: await addAdjustment(other) } }))).toEqual({ status: "refused", message: TASK_WORDS.adjustmentGone });
    expect(await createTask(s.store, s.manager, input({ link: { planogramId: s.planogramId, adjustmentId: await adjustmentIn(s, "ended") } }))).toEqual({ status: "refused", message: TASK_WORDS.adjustmentGone });
    expect(await db.select().from(tasks).where(eq(tasks.storeId, s.store))).toEqual([]);
  });
});

describe("updateTask", () => {
  it("changes the fields, bumps the version and clears a name when nobody is assigned", async () => {
    const s = await taskStore("tw-update");
    const id = await addTask(s, assigned(s.worker));
    expect((await updateTask(s.store, s.manager, id, 1, input({ title: "New title", assigneeId: null }))).status).toBe("saved");
    expect(await taskRow(id)).toMatchObject({ title: "New title", assignedTo: null, assignedToName: null, version: 2 });
  });

  it("refuses a stale version and writes nothing", async () => {
    const s = await taskStore("tw-update-stale");
    const id = await addTask(s);
    expect(await updateTask(s.store, s.manager, id, 7, input({ title: "Nope" }))).toEqual({ status: "refused", message: TASK_WORDS.stale });
    expect((await taskRow(id)).title).toBe("Reset the front table");
  });

  it("refuses a completed task, a missing one and an actor who does not manage tasks", async () => {
    const s = await taskStore("tw-update-locked");
    const done = await addTask(s, { state: "complete", completedAt: new Date(), completedByName: "Wes" });
    expect(await updateTask(s.store, s.manager, done, 1, input())).toEqual({ status: "refused", message: TASK_WORDS.completeLocked });
    expect(await updateTask(s.store, s.manager, crypto.randomUUID(), 1, input())).toEqual({ status: "refused", message: TASK_WORDS.gone });
    expect((await updateTask(s.store, s.worker, await addTask(s), 1, input())).status).toBe("refused");
  });
});

describe("updateTask with a Quick Adjust that has ended", () => {
  it("keeps an unchanged link to it, and still refuses a new link to one", async () => {
    const s = await taskStore("tw-update-ended");
    const adjustmentId = await adjustmentIn(s, "published");
    const id = await addTask(s, { planogramId: s.planogramId, adjustmentId });
    await db.update(planogramAdjustments).set({ state: "ended", endedReason: "reverted", endedAt: new Date() }).where(eq(planogramAdjustments.id, adjustmentId));
    const link = { planogramId: s.planogramId, adjustmentId };
    expect((await updateTask(s.store, s.manager, id, 1, input({ title: "New title", link }))).status).toBe("saved");
    const other = await addTask(s, { planogramId: s.planogramId });
    expect(await updateTask(s.store, s.manager, other, 1, input({ link }))).toEqual({ status: "refused", message: TASK_WORDS.adjustmentGone });
  });
});

describe("deleteTask", () => {
  it("deletes an open task pinned to its version, and only that", async () => {
    const s = await taskStore("tw-delete");
    const id = await addTask(s);
    expect(await deleteTask(s.store, s.manager, id, 2)).toEqual({ status: "refused", message: TASK_WORDS.stale });
    expect((await deleteTask(s.store, s.manager, id, 1)).status).toBe("saved");
    expect(await db.select().from(tasks).where(eq(tasks.id, id))).toEqual([]);
  });

  it("keeps a completed task, and refuses an actor who does not manage tasks", async () => {
    const s = await taskStore("tw-delete-keep");
    const done = await addTask(s, { state: "complete", completedAt: new Date(), completedByName: "Wes" });
    expect(await deleteTask(s.store, s.manager, done, 1)).toEqual({ status: "refused", message: TASK_WORDS.completeLocked });
    expect((await deleteTask(s.store, s.worker, await addTask(s), 1)).status).toBe("refused");
    expect(await taskRow(done)).toBeDefined();
  });
});

describe("startTask", () => {
  it("lets the assignee start it, and a manager start anyone's", async () => {
    const s = await taskStore("tw-start");
    const mine = await addTask(s, assigned(s.worker));
    const theirs = await addTask(s, assigned(s.other));
    expect((await startTask(s.store, s.worker, mine)).status).toBe("saved");
    expect(await taskRow(mine)).toMatchObject({ state: "in_progress", version: 2 });
    expect((await taskRow(mine)).startedAt).not.toBeNull();
    expect((await startTask(s.store, s.manager, theirs)).status).toBe("saved");
  });

  it("refuses someone else's task and an unassigned one for a non-manager, leaving them not started", async () => {
    const s = await taskStore("tw-start-no");
    const theirs = await addTask(s, assigned(s.other));
    const nobody = await addTask(s);
    expect(await startTask(s.store, s.worker, theirs)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect(await startTask(s.store, s.worker, nobody)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect([(await taskRow(theirs)).state, (await taskRow(nobody)).state]).toEqual(["not_started", "not_started"]);
  });

  it("refuses a former member, who has no member row, on their own old task", async () => {
    const s = await taskStore("tw-start-former");
    const id = await addTask(s, assigned(s.worker));
    await db.delete(member).where(eq(member.userId, s.worker.id));
    expect(await startTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect((await taskRow(id)).state).toBe("not_started");
  });

  it("is conditional on the status: a second start reads as a reload, and a completed task as complete", async () => {
    const s = await taskStore("tw-start-twice");
    const id = await addTask(s, assigned(s.worker));
    await startTask(s.store, s.worker, id);
    expect(await startTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.stale });
    await publish(s);
    expect((await completeTask(s.store, s.worker, id)).status).toBe("saved");
    expect(await startTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.alreadyComplete });
    expect(await startTask(s.store, s.worker, crypto.randomUUID())).toEqual({ status: "refused", message: TASK_WORDS.gone });
  });
});
