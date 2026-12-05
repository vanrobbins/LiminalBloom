// Task writes (0.8.1 spec §4.2, §4.3): create, update, delete, start. Each is one store-scoped batch; every change to an
// existing row is guarded (a guard that matches nothing raises, and the batch rolls back), by the version the form read
// or by the status. The actor comes from the session, and the own-or-manage check is part of the statement's WHERE, so it
// reads `assigned_to` at the moment of the write. Completing is in complete.ts.

import "server-only";

import { and, eq, ne, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustments, planograms, tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";
import { databaseError } from "@/lib/products/errors";
import { guarded } from "@/lib/products/write";

import { memberName } from "./members";
import { taskQuery } from "./rows";
import type { TaskInput } from "./schemas";
import type { TaskActor, TaskOutcome } from "./types";
import { TASK_WORDS } from "./words";

export const refused = (message: string): { status: "refused"; message: string } => ({ status: "refused", message });

/** The assignee's name when they are in this store; a refusal otherwise. `undefined` = nobody assigned. */
async function assignee(storeId: string, userId: string | null): Promise<{ name: string | null } | { message: string }> {
  if (userId === null) return { name: null };
  const name = await memberName(storeId, userId);
  return name === null ? { message: TASK_WORDS.notInStore } : { name };
}

/** The link read back in the store, so a stray id reads as words, not a constraint error. `keep` is the Quick Adjust already on the task: unchanged, it may have ended. */
async function linkProblem(storeId: string, link: TaskInput["link"], keep: string | null = null): Promise<string | null> {
  if (!link) return null;
  const [plan, adjustment] = await withStore(storeId, [
    db.select({ id: planograms.id }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.id, link.planogramId))),
    db
      .select({ state: planogramAdjustments.state })
      .from(planogramAdjustments)
      .where(and(eq(planogramAdjustments.storeId, storeId), eq(planogramAdjustments.id, link.adjustmentId ?? "00000000-0000-0000-0000-000000000000"), eq(planogramAdjustments.planogramId, link.planogramId))),
  ]);
  if (plan.length === 0) return TASK_WORDS.linkGone;
  if (link.adjustmentId !== null && (adjustment.length === 0 || (adjustment[0].state === "ended" && link.adjustmentId !== keep))) return TASK_WORDS.adjustmentGone;
  return null;
}

/** A foreign key refused: the planogram, the Quick Adjust or the person went between the check and the write. */
const isForeignKey = (error: unknown) => databaseError(error)?.code === "23503";

const fields = (input: TaskInput, person: { name: string | null }) => ({
  title: input.title,
  note: input.note,
  planogramId: input.link?.planogramId ?? null,
  adjustmentId: input.link?.adjustmentId ?? null,
  assignedTo: input.assigneeId,
  assignedToName: input.assigneeId === null ? null : person.name,
  dueDate: input.dueDate,
});

export async function createTask(storeId: string, actor: TaskActor, input: TaskInput): Promise<TaskOutcome<{ id: string }>> {
  if (!actor.manages) return refused(TASK_WORDS.cantCreate);
  const person = await assignee(storeId, input.assigneeId);
  if ("message" in person) return refused(person.message);
  const problem = await linkProblem(storeId, input.link);
  if (problem) return refused(problem);
  const id = crypto.randomUUID();
  try {
    await withStore(storeId, [db.insert(tasks).values({ id, storeId, ...fields(input, person), createdBy: actor.id, createdByName: actor.name })]);
  } catch (error) {
    if (isForeignKey(error)) return refused(TASK_WORDS.linkGone);
    throw error;
  }
  return { status: "saved", id };
}

/** Why a guarded write on an existing task matched nothing, in words: it is gone, complete, or someone else saved first. */
async function whyNot(storeId: string, id: string): Promise<string> {
  const [[row]] = await withStore(storeId, [taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.id, id)))]);
  if (!row) return TASK_WORDS.gone;
  return row.state === "complete" ? TASK_WORDS.completeLocked : TASK_WORDS.stale;
}

export async function updateTask(storeId: string, actor: TaskActor, id: string, expectedVersion: number, input: TaskInput): Promise<TaskOutcome> {
  if (!actor.manages) return refused(TASK_WORDS.cantCreate);
  const person = await assignee(storeId, input.assigneeId);
  if ("message" in person) return refused(person.message);
  const [stored] = input.link?.adjustmentId ? await withStore(storeId, [db.select({ adjustmentId: tasks.adjustmentId }).from(tasks).where(and(eq(tasks.storeId, storeId), eq(tasks.id, id)))]) : [[]];
  const problem = await linkProblem(storeId, input.link, stored[0]?.adjustmentId ?? null);
  if (problem) return refused(problem);
  try {
    await withStore(storeId, [
      guarded(
        db
          .update(tasks)
          .set({ ...fields(input, person), version: sql`${tasks.version} + 1`, updatedAt: new Date() })
          .where(and(eq(tasks.storeId, storeId), eq(tasks.id, id), eq(tasks.version, expectedVersion), ne(tasks.state, "complete")))
          .returning({ id: tasks.id }),
        "task",
      ),
    ]);
  } catch (error) {
    if (isForeignKey(error)) return refused(TASK_WORDS.linkGone);
    if (conflictLabel(error) === null) throw error;
    return refused(await whyNot(storeId, id));
  }
  return { status: "saved" };
}

export async function deleteTask(storeId: string, actor: TaskActor, id: string, expectedVersion: number): Promise<TaskOutcome> {
  if (!actor.manages) return refused(TASK_WORDS.notYours);
  try {
    await withStore(storeId, [
      guarded(db.delete(tasks).where(and(eq(tasks.storeId, storeId), eq(tasks.id, id), eq(tasks.version, expectedVersion), ne(tasks.state, "complete"))).returning({ id: tasks.id }), "task"),
    ]);
  } catch (error) {
    if (conflictLabel(error) === null) throw error;
    return refused(await whyNot(storeId, id));
  }
  return { status: "saved" };
}

/** The assignee, or someone who manages tasks: checked in the statement, against the row as it is at the write. */
export const ownOrManage = (actor: TaskActor): SQL | undefined => (actor.manages ? undefined : eq(tasks.assignedTo, actor.id));

/** Not started -> in progress, conditional on the status. A second tap, or a task someone else moved, reads as a reload. */
export async function startTask(storeId: string, actor: TaskActor, id: string): Promise<TaskOutcome> {
  // A former member reaching the store by a company role has no member row, so no task of theirs.
  if (!actor.manages && (await memberName(storeId, actor.id)) === null) return refused(TASK_WORDS.notYours);
  try {
    await withStore(storeId, [
      guarded(
        db
          .update(tasks)
          .set({ state: "in_progress", startedAt: new Date(), version: sql`${tasks.version} + 1`, updatedAt: new Date() })
          .where(and(eq(tasks.storeId, storeId), eq(tasks.id, id), eq(tasks.state, "not_started"), ownOrManage(actor)))
          .returning({ id: tasks.id }),
        "task",
      ),
    ]);
  } catch (error) {
    if (conflictLabel(error) === null) throw error;
    const [[row]] = await withStore(storeId, [taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.id, id)))]);
    if (!row) return refused(TASK_WORDS.gone);
    if (!actor.manages && row.assigneeId !== actor.id) return refused(TASK_WORDS.notYours);
    return refused(row.state === "complete" ? TASK_WORDS.alreadyComplete : TASK_WORDS.stale);
  }
  return { status: "saved" };
}

