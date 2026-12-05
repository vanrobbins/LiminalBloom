import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramAdjustments, planograms } from "@/db/schema";
import { member } from "@/db/auth-schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { completeTask } from "./complete";
import { addTask, adjustmentIn, adjustmentRow, assigned, planogramRow, publish, taskRow, taskStore } from "./test-tasks";
import { nothingPublished, publishedSince, TASK_WORDS } from "./words";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("a plain task", () => {
  it("is completed by its assignee, who is recorded", async () => {
    const s = await taskStore("tc-plain");
    const id = await addTask(s, assigned(s.worker));
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "saved" });
    expect(await taskRow(id)).toMatchObject({ state: "complete", completedBy: s.worker.id, completedByName: "Wes Worker", setVersion: null, version: 2 });
    expect((await taskRow(id)).completedAt).not.toBeNull();
  });

  it("is completed by a manager on someone's behalf, under the manager's name", async () => {
    const s = await taskStore("tc-manager");
    const id = await addTask(s, assigned(s.worker));
    expect(await completeTask(s.store, s.manager, id)).toEqual({ status: "saved" });
    expect(await taskRow(id)).toMatchObject({ completedBy: s.manager.id, completedByName: "Mia Manager" });
  });

  it("is refused to someone it is not assigned to, and for an unassigned task to a non-manager; both stay open", async () => {
    const s = await taskStore("tc-own");
    const theirs = await addTask(s, assigned(s.other));
    const nobody = await addTask(s);
    expect(await completeTask(s.store, s.worker, theirs)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect(await completeTask(s.store, s.worker, nobody)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect([(await taskRow(theirs)).state, (await taskRow(nobody)).state]).toEqual(["not_started", "not_started"]);
    expect(await completeTask(s.store, s.manager, nobody)).toEqual({ status: "saved" });
  });

  it("reads as already complete the second time, and as gone when there is no such task", async () => {
    const s = await taskStore("tc-twice");
    const id = await addTask(s, assigned(s.worker));
    await completeTask(s.store, s.worker, id);
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "already" });
    expect(await completeTask(s.store, s.worker, crypto.randomUUID())).toEqual({ status: "refused", message: TASK_WORDS.gone });
  });

  it("gives someone else the refusal, not saved, once the task is complete", async () => {
    const s = await taskStore("tc-done-other");
    const id = await addTask(s, assigned(s.worker));
    await completeTask(s.store, s.worker, id);
    expect(await completeTask(s.store, s.other, id)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
  });

  it("refuses a former member, who has no member row, even on their own old task", async () => {
    const s = await taskStore("tc-former");
    const id = await addTask(s, assigned(s.worker));
    await db.delete(member).where(eq(member.userId, s.worker.id));
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.notYours });
    expect((await taskRow(id)).state).toBe("not_started");
  });

  it("lets only one of two people completing at once win, and the other sees it already complete", async () => {
    const s = await taskStore("tc-both");
    const id = await addTask(s, assigned(s.worker));
    const outcomes = await Promise.all([completeTask(s.store, s.worker, id), completeTask(s.store, s.manager, id)]);
    expect(outcomes.map((o) => o.status).sort()).toEqual(["already", "saved"]);
    expect((await taskRow(id)).version).toBe(2);
  });
});

describe("a task linked to a planogram", () => {
  it("marks the published version set on the floor, records the number, and does not bump the planogram", async () => {
    const s = await taskStore("tc-plan");
    await publish(s, 3);
    const before = await planogramRow(s);
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "saved" });
    const after = await planogramRow(s);
    expect(after).toMatchObject({ floorSetVersion: 3, floorSetByName: "Wes Worker", publishedVersion: 3 });
    expect(after.floorSetAt).not.toBeNull();
    expect(after.version).toBe(before.version);
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(await taskRow(id)).toMatchObject({ state: "complete", setVersion: 3 });
  });

  it("refuses when nothing is published: no mark, and the task stays open", async () => {
    const s = await taskStore("tc-plan-none");
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
    const out = await completeTask(s.store, s.worker, id);
    expect(out).toMatchObject({ status: "refused" });
    expect((out as { message: string }).message).toBe(nothingPublished("Front table 1"));
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: null, floorSetAt: null, floorSetByName: null });
    expect((await taskRow(id)).state).toBe("not_started");
  });

  it("re-marks with the newer time and name when another task already marked the version", async () => {
    const s = await taskStore("tc-plan-twice");
    await publish(s, 1);
    const a = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
    const b = await addTask(s, { ...assigned(s.other), planogramId: s.planogramId });
    await completeTask(s.store, s.worker, a);
    await completeTask(s.store, s.other, b);
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: 1, floorSetByName: "Oli Other" });
  });

  it("refuses, and marks nothing, when a newer version was published than the one the dialog named", async () => {
    const s = await taskStore("tc-plan-stale");
    await publish(s, 1);
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
    await publish(s, 2);
    expect(await completeTask(s.store, s.worker, id, 1)).toEqual({ status: "refused", message: publishedSince(2) });
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: null, floorSetAt: null });
    expect((await taskRow(id)).state).toBe("not_started");
    expect(await completeTask(s.store, s.worker, id, 2)).toEqual({ status: "saved" });
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: 2 });
  });

  it("leaves a mark that matches what its own task recorded, whichever of a publish and a complete lands first", async () => {
    for (let i = 0; i < 4; i++) {
      const s = await taskStore(`tc-race-${i}`);
      await publish(s, 1);
      const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId });
      await Promise.all([completeTask(s.store, s.worker, id), publish(s, 2)]);
      const plan = await planogramRow(s);
      const task = await taskRow(id);
      expect(task.state).toBe("complete");
      expect([1, 2]).toContain(task.setVersion);
      // The mark is the number the task marked, never a number from a publish that landed after it.
      expect(plan.floorSetVersion).toBe(task.setVersion);
      expect(plan.publishedVersion).toBe(2);
    }
  });
});

describe("a task linked to a Quick Adjust", () => {
  const linked = async (state: "draft" | "published" | "ended", label: string) => {
    const s = await taskStore(label);
    await publish(s, 1);
    const adjustmentId = await adjustmentIn(s, state);
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId, adjustmentId });
    return { s, id, adjustmentId };
  };

  it("is refused while the Quick Adjust is a draft", async () => {
    const { s, id, adjustmentId } = await linked("draft", "tc-adj-draft");
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.adjustmentDraft });
    expect((await adjustmentRow(adjustmentId)).floorSetAt).toBeNull();
    expect((await taskRow(id)).state).toBe("not_started");
  });

  it("is refused once the Quick Adjust has ended", async () => {
    const { s, id } = await linked("ended", "tc-adj-ended");
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "refused", message: TASK_WORDS.adjustmentEnded });
  });

  it("marks a published Quick Adjust, and leaves the planogram's own mark and the adjustment's version alone", async () => {
    const { s, id, adjustmentId } = await linked("published", "tc-adj-pub");
    const before = await adjustmentRow(adjustmentId);
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "saved" });
    const after = await adjustmentRow(adjustmentId);
    expect(after).toMatchObject({ floorSetByName: "Wes Worker", version: before.version });
    expect(after.floorSetAt).not.toBeNull();
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: null });
    expect(await taskRow(id)).toMatchObject({ state: "complete", setVersion: null });
  });
});

it("does not touch any planogram of another store", async () => {
  const a = await taskStore("tc-iso-a");
  const b = await taskStore("tc-iso-b");
  await publish(a, 1);
  await publish(b, 1);
  const id = await addTask(a, { ...assigned(a.worker), planogramId: a.planogramId });
  // An actor of another store completing this store's task finds nothing.
  expect(await completeTask(b.store, b.manager, id)).toEqual({ status: "refused", message: TASK_WORDS.gone });
  expect((await db.select().from(planograms).where(eq(planograms.id, a.planogramId)))[0].floorSetVersion).toBeNull();
});

describe("a task with no link left", () => {
  it("completes as a plain task when its Quick Adjust was discarded after it was linked", async () => {
    const s = await taskStore("tc-discarded");
    await publish(s, 1);
    const adjustmentId = await adjustmentIn(s, "draft");
    const id = await addTask(s, { ...assigned(s.worker), planogramId: s.planogramId, adjustmentId });
    await db.delete(planogramAdjustments).where(eq(planogramAdjustments.id, adjustmentId));
    expect(await completeTask(s.store, s.worker, id)).toEqual({ status: "saved" });
    expect(await planogramRow(s)).toMatchObject({ floorSetVersion: 1 });
  });
});
