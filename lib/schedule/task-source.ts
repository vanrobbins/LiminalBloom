// The seam between the schedule and tasks (0.8.2 spec §3): the package never reads tasks, so the app hands it these.
// `scheduleTasks` is what a block's Tasks section offers; `scheduleLinks` is the package's `deps.links` (the link table
// is an app table, so both of its foreign keys hold: the block and the task, in this store).

import "server-only";

import { and, eq, inArray, ne, or, type SQLWrapper } from "drizzle-orm";

import { db } from "@/db";
import { scheduleBlockTasks, tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { storeMembers } from "@/lib/tasks/members";
import { taskQuery, toTaskRow } from "@/lib/tasks/rows";
import { sortTasks, taskStatus } from "@/lib/tasks/status";
import { assigneeText, linkText } from "@/lib/tasks/words";
import { scheduleBlocks } from "@liminal-bloom/scheduler/schema";
import type { ScheduleDeps } from "@liminal-bloom/scheduler/server";
import type { ScheduleTask } from "@liminal-bloom/scheduler/model";

/**
 * Every open task, plus the completed ones linked to a block this week (`linkedIds`), so a block still shows what was
 * done. Open first in the tasks screens' order (overdue, in progress, not started), completed last.
 */
export async function scheduleTasks(storeId: string, today: string, linkedIds: string[]): Promise<ScheduleTask[]> {
  const where = and(eq(tasks.storeId, storeId), linkedIds.length > 0 ? or(ne(tasks.state, "complete"), inArray(tasks.id, linkedIds)) : ne(tasks.state, "complete"));
  const [[rows], members] = await Promise.all([withStore(storeId, [taskQuery(where)]), storeMembers(storeId)]);
  const memberIds = new Set(members.map((m) => m.userId));
  return sortTasks(rows.map((r) => toTaskRow(r, memberIds)), today).map((t) => {
    const who = assigneeText(t);
    return { id: t.id, title: t.title, assigneeName: who === "Unassigned" ? null : who, dueDate: t.dueDate, status: taskStatus(t, today), forText: linkText(t) };
  });
}

export function scheduleLinks(storeId: string): NonNullable<ScheduleDeps["links"]> {
  return {
    select: (scheduleIds: SQLWrapper) =>
      db
        .select({ scheduleId: scheduleBlocks.scheduleId, blockId: scheduleBlockTasks.blockId, taskId: scheduleBlockTasks.taskId })
        .from(scheduleBlockTasks)
        .innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockTasks.blockId))
        .where(and(eq(scheduleBlockTasks.storeId, storeId), inArray(scheduleBlocks.scheduleId, scheduleIds))),
    // Every id must be a task of this store that is not complete (a completed task can't be linked, only kept).
    check: async (taskIds) => {
      if (taskIds.length === 0) return true;
      const [rows] = await withStore(storeId, [db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.storeId, storeId), inArray(tasks.id, taskIds), ne(tasks.state, "complete")))]);
      return rows.length === new Set(taskIds).size;
    },
    statements: (adds, removes) => [
      ...(removes.length > 0 ? [db.delete(scheduleBlockTasks).where(and(eq(scheduleBlockTasks.storeId, storeId), or(...removes.map((l) => and(eq(scheduleBlockTasks.blockId, l.blockId), eq(scheduleBlockTasks.taskId, l.taskId))))))] : []),
      ...(adds.length > 0 ? [db.insert(scheduleBlockTasks).values(adds.map((l) => ({ storeId, blockId: l.blockId, taskId: l.taskId })))] : []),
    ],
  };
}
