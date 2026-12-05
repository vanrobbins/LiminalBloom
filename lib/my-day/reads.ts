// The statements My Day and the Hub share (0.8.3 spec §4.1, §4.5). They only build queries: callers run them in withStore.

import "server-only";

import { and, eq, exists, gte, ne, not, sql } from "drizzle-orm";

import { db } from "@/db";
import { scheduleBlockTasks, tasks } from "@/db/schema";
import { scheduleBlocks, schedules } from "@liminal-bloom/scheduler/schema";

/** The viewer's open tasks that no block on a day of `today` or later holds (any person's block). */
export function unscheduledWhere(storeId: string, userId: string, today: string) {
  const scheduled = db
    .select({ one: sql`1` })
    .from(scheduleBlockTasks)
    .innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockTasks.blockId))
    .innerJoin(schedules, eq(schedules.id, scheduleBlocks.scheduleId))
    .where(and(eq(scheduleBlockTasks.storeId, tasks.storeId), eq(scheduleBlockTasks.taskId, tasks.id), gte(schedules.day, today)));
  return and(eq(tasks.storeId, storeId), eq(tasks.assignedTo, userId), ne(tasks.state, "complete"), not(exists(scheduled)));
}
