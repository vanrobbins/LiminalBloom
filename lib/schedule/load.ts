// What /schedule reads for one request (0.8.2 spec §5.5): the week and the colours in one batch (with the last days that
// have a schedule, for Copy from), then the task list and, for an editor only, "Not scheduled yet".

import "server-only";

import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import type { Member } from "@/lib/current-member";
import { loadWeekQueries, type Queries } from "@liminal-bloom/scheduler/server";
import { schedules } from "@liminal-bloom/scheduler/schema";
import type { ScheduleTaskSource, Week } from "@liminal-bloom/scheduler/model";

import { type Coverage, coverage } from "./coverage";
import { scheduleDeps } from "./deps";
import { scheduleTasks } from "./task-source";

export const RECENT_DAYS = 14;

export type RecentDay = { id: string; day: string };
export type ScheduleData = { week: Week; taskSource: ScheduleTaskSource; coverage: Coverage | null; recent: RecentDay[] };

export async function loadSchedule(member: Member, anchor: string, today: string, canEdit: boolean): Promise<ScheduleData> {
  const { activeStoreId: storeId, user } = member;
  const deps = scheduleDeps(storeId, { id: user.id, name: user.name || user.email });
  const { queries, toWeek } = loadWeekQueries(deps, anchor);
  const recentQuery = db.select({ id: schedules.id, day: schedules.day }).from(schedules).where(eq(schedules.storeId, storeId)).orderBy(desc(schedules.day)).limit(RECENT_DAYS);
  const results = (await deps.run([...queries, recentQuery] as unknown as Queries)) as unknown as unknown[][];
  const week = toWeek(results);
  const linked = [...new Set(week.days.flatMap((d) => d.links.map((l) => l.taskId)))];
  const [tasks, uncovered] = await Promise.all([scheduleTasks(storeId, today, linked), canEdit ? coverage(storeId, today) : null]);
  return { week, taskSource: { tasks, canLink: canEdit }, coverage: uncovered, recent: canEdit ? (results[queries.length] as RecentDay[]) : [] };
}
