// The one select every task read shares (0.8.1 spec §6): the task, its planogram's name and published number, and the floor
// marks. Run inside withStore (row-level security on). `leftStore` needs the store's member ids, which only the owner can read.

import "server-only";

import { and, eq, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planogramAdjustments, planograms, tasks } from "@/db/schema";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";

import type { TaskFloor, TaskRow } from "./types";

const columns = {
  id: tasks.id,
  title: tasks.title,
  note: tasks.note,
  state: tasks.state,
  dueDate: tasks.dueDate,
  startedAt: tasks.startedAt,
  completedAt: tasks.completedAt,
  completedByName: tasks.completedByName,
  setVersion: tasks.setVersion,
  createdByName: tasks.createdByName,
  createdAt: tasks.createdAt,
  version: tasks.version,
  assigneeId: tasks.assignedTo,
  assigneeName: tasks.assignedToName,
  planogramId: tasks.planogramId,
  adjustmentId: tasks.adjustmentId,
  fixtureId: planograms.fixtureId,
  fixtureName: planogramNameSql,
  published: planograms.publishedVersion,
  floorSetVersion: planograms.floorSetVersion,
  floorSetAt: planograms.floorSetAt,
  floorSetByName: planograms.floorSetByName,
  adjustmentState: planogramAdjustments.state,
  adjustmentSetAt: planogramAdjustments.floorSetAt,
  adjustmentSetBy: planogramAdjustments.floorSetByName,
};

type Raw = Awaited<ReturnType<typeof taskQuery>>[number];

/** The tasks matching `where` (it must pin the store), with their links joined. */
export const taskQuery = (where: SQL | undefined) =>
  db
    .select(columns)
    .from(tasks)
    .leftJoin(planograms, and(eq(planograms.storeId, tasks.storeId), eq(planograms.id, tasks.planogramId)))
    .leftJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
    .leftJoin(frameRuns, frameRunJoin)
    .leftJoin(planogramAdjustments, and(eq(planogramAdjustments.storeId, tasks.storeId), eq(planogramAdjustments.id, tasks.adjustmentId)))
    .where(where);

function floorOf(r: Raw): TaskFloor | null {
  if (r.planogramId === null) return null;
  if (r.adjustmentId !== null && r.adjustmentState !== null) {
    return { kind: "adjustment", state: r.adjustmentState, set: r.adjustmentSetAt && r.adjustmentSetBy ? { at: r.adjustmentSetAt, by: r.adjustmentSetBy } : null };
  }
  // The mark belongs to the version it was made for: a newer publish makes it false without a write.
  const set = r.floorSetVersion !== null && r.floorSetVersion === r.published && r.floorSetAt && r.floorSetByName ? { at: r.floorSetAt, by: r.floorSetByName } : null;
  return { kind: "planogram", published: r.published, set };
}

export function toTaskRow(r: Raw, memberIds: ReadonlySet<string>): TaskRow {
  return {
    id: r.id,
    title: r.title,
    note: r.note,
    state: r.state,
    dueDate: r.dueDate,
    startedAt: r.startedAt,
    completedAt: r.completedAt,
    completedByName: r.completedByName,
    setVersion: r.setVersion,
    createdByName: r.createdByName,
    createdAt: r.createdAt,
    version: r.version,
    assigneeId: r.assigneeId,
    assigneeName: r.assigneeName,
    // Not a member now: removed, moved, or the account is gone (assigned_to null with the name kept).
    leftStore: r.assigneeId === null ? r.assigneeName !== null : !memberIds.has(r.assigneeId),
    planogramId: r.planogramId,
    adjustmentId: r.adjustmentId,
    fixtureId: r.planogramId === null ? null : r.fixtureId,
    fixtureName: r.planogramId === null ? null : r.fixtureName,
    floor: floorOf(r),
  };
}
