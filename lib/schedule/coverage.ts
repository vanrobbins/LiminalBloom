// "Not scheduled yet" (0.8.2 spec §5.7): open tasks due within two weeks that no block covers on or before their due day,
// and planograms due in the same window with nothing set and no open task. One select each, run in one batch, and only
// for a person who holds schedule.edit (the caller decides; nothing here checks).

import "server-only";

import { and, asc, eq, exists, gte, isNotNull, lte, ne, not, sql } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planograms, scheduleBlockTasks, tasks } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";
import { storeMembers } from "@/lib/tasks/members";
import { assigneeText } from "@/lib/tasks/words";
import { scheduleBlocks, schedules } from "@liminal-bloom/scheduler/schema";
import { addDays, weekStartOf } from "@liminal-bloom/scheduler/time";

export const COVERAGE_DAYS = 14;

export type UnscheduledTask = { id: string; title: string; dueDate: string; assignee: string };
export type UnscheduledPlanogram = { planogramId: string; fixtureId: string; name: string; dueDate: string };
export type Coverage = { tasks: UnscheduledTask[]; planograms: UnscheduledPlanogram[] };

export async function coverage(storeId: string, today: string): Promise<Coverage> {
  const until = addDays(today, COVERAGE_DAYS);
  // A block on a day on or before the due date covers the task.
  const covered = db
    .select({ one: sql`1` })
    .from(scheduleBlockTasks)
    .innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockTasks.blockId))
    .innerJoin(schedules, eq(schedules.id, scheduleBlocks.scheduleId))
    .where(and(eq(scheduleBlockTasks.storeId, tasks.storeId), eq(scheduleBlockTasks.taskId, tasks.id), lte(schedules.day, tasks.dueDate)));
  const hasOpenTask = db
    .select({ one: sql`1` })
    .from(tasks)
    .where(and(eq(tasks.storeId, planograms.storeId), eq(tasks.planogramId, planograms.id), ne(tasks.state, "complete")));
  const [[taskRows, planogramRows], members] = await Promise.all([
    withStore(storeId, [
      db
        .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, assigneeId: tasks.assignedTo, assigneeName: tasks.assignedToName })
        .from(tasks)
        .where(and(eq(tasks.storeId, storeId), ne(tasks.state, "complete"), isNotNull(tasks.dueDate), lte(tasks.dueDate, until), not(exists(covered))))
        .orderBy(asc(tasks.dueDate), asc(tasks.title)),
      db
        .select({ planogramId: planograms.id, fixtureId: planograms.fixtureId, name: planogramNameSql, dueDate: planograms.dueDate })
        .from(planograms)
        .innerJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
        .leftJoin(frameRuns, frameRunJoin)
        .where(and(
          eq(planograms.storeId, storeId), isNotNull(planograms.dueDate), lte(planograms.dueDate, until),
          // Set on the floor means the published number is the one marked set; a draft-only planogram is never set.
          sql`(${planograms.floorSetVersion} is distinct from ${planograms.publishedVersion} or ${planograms.publishedVersion} is null)`,
          not(exists(hasOpenTask)),
        ))
        .orderBy(asc(planograms.dueDate)),
    ]),
    storeMembers(storeId),
  ]);
  const memberIds = new Set(members.map((m) => m.userId));
  return {
    tasks: taskRows.map((t) => ({
      id: t.id, title: t.title, dueDate: t.dueDate as string,
      assignee: assigneeText({ assigneeId: t.assigneeId, assigneeName: t.assigneeName, leftStore: t.assigneeId === null ? t.assigneeName !== null : !memberIds.has(t.assigneeId) }),
    })),
    planograms: planogramRows.map((p) => ({ planogramId: p.planogramId, fixtureId: p.fixtureId, name: p.name ?? "Unnamed fixture", dueDate: p.dueDate as string })).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name)),
  };
}

/** The Hub card's read (0.8.2 spec §6.6): the lists, their count, and whether this Monday-to-Sunday week has any schedule day. */
export type VmTimeHub = Coverage & { today: string; total: number; weekHasDays: boolean };

export async function vmTimeHub(storeId: string, today: string): Promise<VmTimeHub> {
  const start = weekStartOf(today);
  const [cover, [dayRows]] = await Promise.all([
    coverage(storeId, today),
    withStore(storeId, [
      db.select({ day: schedules.day }).from(schedules).where(and(eq(schedules.storeId, storeId), gte(schedules.day, start), lte(schedules.day, addDays(start, 6)))).limit(1),
    ]),
  ]);
  return { ...cover, today, total: cover.tasks.length + cover.planograms.length, weekHasDays: dayRows.length > 0 };
}
