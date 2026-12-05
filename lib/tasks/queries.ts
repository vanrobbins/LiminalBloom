// Task reads (0.8.1 spec §5, §6), each a store-scoped batch with explicit store filters; row-level security hides other
// stores even if one were missing. Status is derived in JS from the store's today (status.ts), never stored.

import "server-only";

import { and, desc, eq, inArray, ne } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustments, planograms, tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import { storeMembers } from "./members";
import { taskQuery, toTaskRow } from "./rows";
import { sortTasks, taskStatus } from "./status";
import type { TaskRow, TaskSource } from "./types";

export const YOURS_COMPLETED = 20;
export const EVERYONE_COMPLETE = 50;

export type StoreFilter = "open" | "overdue" | "unassigned" | "complete";
export const STORE_FILTERS: readonly StoreFilter[] = ["open", "overdue", "unassigned", "complete"];

const open = (storeId: string) => and(eq(tasks.storeId, storeId), ne(tasks.state, "complete"));

async function memberIds(storeId: string): Promise<Set<string>> {
  return new Set((await storeMembers(storeId)).map((m) => m.userId));
}

/** A task as the sheet shows it, or null when it is not in this store. */
export async function taskById(storeId: string, id: string): Promise<TaskRow | null> {
  const [[[row]], members] = await Promise.all([withStore(storeId, [taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.id, id)))]), memberIds(storeId)]);
  return row ? toTaskRow(row, members) : null;
}

/** The viewer's open tasks in order, and their last completed ones, newest first. */
export async function yourTasks(storeId: string, userId: string, today: string): Promise<{ open: TaskRow[]; completed: TaskRow[] }> {
  const mine = eq(tasks.assignedTo, userId);
  const [[opened, completed], members] = await Promise.all([
    withStore(storeId, [
      taskQuery(and(open(storeId), mine)),
      taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.state, "complete"), mine)).orderBy(desc(tasks.completedAt)).limit(YOURS_COMPLETED),
    ]),
    memberIds(storeId),
  ]);
  return { open: sortTasks(opened.map((r) => toTaskRow(r, members)), today), completed: completed.map((r) => toTaskRow(r, members)) };
}

/** Everyone's tasks for one filter, in order. `fixtureId` narrows to one planogram's tasks (the "+ N more" link). */
export async function storeTasks(storeId: string, filter: StoreFilter, today: string, fixtureId: string | null = null): Promise<TaskRow[]> {
  const forFixture = fixtureId ? eq(planograms.fixtureId, fixtureId) : undefined;
  const finished = filter === "complete";
  const query = finished ? taskQuery(and(eq(tasks.storeId, storeId), eq(tasks.state, "complete"), forFixture)).orderBy(desc(tasks.completedAt)).limit(EVERYONE_COMPLETE) : taskQuery(and(open(storeId), forFixture));
  const [[rows], members] = await Promise.all([withStore(storeId, [query]), memberIds(storeId)]);
  const all = rows.map((r) => toTaskRow(r, members));
  if (finished) return all;
  const kept = all.filter((t) => (filter === "overdue" ? taskStatus(t, today) === "overdue" : filter === "unassigned" ? t.assigneeId === null || t.leftStore : true));
  return sortTasks(kept, today);
}

/** A planogram's open tasks (its Quick Adjusts' too), in order: Planogram Detail's lines. */
export async function openTasksFor(storeId: string, planogramId: string, today: string): Promise<TaskRow[]> {
  const [[rows], members] = await Promise.all([withStore(storeId, [taskQuery(and(open(storeId), eq(tasks.planogramId, planogramId)))]), memberIds(storeId)]);
  return sortTasks(rows.map((r) => toTaskRow(r, members)), today);
}

/** What 0.8.2's scheduler takes: every open task, with no link or sheet detail. */
export async function taskSource(storeId: string): Promise<TaskSource[]> {
  const [rows] = await withStore(storeId, [
    db.select({ id: tasks.id, title: tasks.title, assigneeId: tasks.assignedTo, assigneeName: tasks.assignedToName, dueDate: tasks.dueDate, state: tasks.state }).from(tasks).where(open(storeId)),
  ]);
  return rows;
}

/** A planogram's id for a fixture (the prefill from `?fixture=`), or null. */
export async function planogramOfFixture(storeId: string, fixtureId: string): Promise<{ id: string; dueDate: string | null; publishedVersion: number | null } | null> {
  const [rows] = await withStore(storeId, [
    db.select({ id: planograms.id, dueDate: planograms.dueDate, publishedVersion: planograms.publishedVersion }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.fixtureId, fixtureId))),
  ]);
  return rows[0] ?? null;
}

/** For each planogram: its open draft, else its published Quick Adjust (spec §11 Q16). */
export async function adjustmentsOf(storeId: string, planogramIds: readonly string[]): Promise<Map<string, string>> {
  if (planogramIds.length === 0) return new Map();
  const [rows] = await withStore(storeId, [
    db
      .select({ id: planogramAdjustments.id, planogramId: planogramAdjustments.planogramId, state: planogramAdjustments.state })
      .from(planogramAdjustments)
      .where(and(eq(planogramAdjustments.storeId, storeId), inArray(planogramAdjustments.planogramId, [...planogramIds]), inArray(planogramAdjustments.state, ["draft", "published"]))),
  ]);
  const out = new Map<string, string>();
  for (const r of rows.filter((x) => x.state === "published")) out.set(r.planogramId, r.id);
  for (const r of rows.filter((x) => x.state === "draft")) out.set(r.planogramId, r.id);
  return out;
}

// Used by the link picker's loader: the planograms (id, fixture, published number, due date) of the store.
export async function planogramIdsByFixture(storeId: string): Promise<Map<string, { id: string; publishedVersion: number | null; dueDate: string | null }>> {
  const [rows] = await withStore(storeId, [
    db.select({ id: planograms.id, fixtureId: planograms.fixtureId, publishedVersion: planograms.publishedVersion, dueDate: planograms.dueDate }).from(planograms).where(eq(planograms.storeId, storeId)),
  ]);
  return new Map(rows.map((r) => [r.fixtureId, { id: r.id, publishedVersion: r.publishedVersion, dueDate: r.dueDate }]));
}

