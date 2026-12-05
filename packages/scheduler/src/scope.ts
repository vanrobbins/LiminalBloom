// Who owns a day: a store (0.8.2) or a personal plan (0.8.4, spec §7.2). `deps` carries exactly one of `storeId` / `planId`;
// this turns it into the columns and values every server query needs, so the four server files never branch on it.

import "server-only";

import { count, eq, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { scheduleBlocks, scheduleCategories, schedules } from "./schema";
import type { ScopedDeps } from "./server-types";

export const PLAN_DAY_INDEX = "schedules_plan_day";
export const PLAN_NAME_INDEX = "schedule_categories_plan_name_unique";

/** How many blocks a plan holds (a plan caps them; row-level security already limits the rows to the plan). */
export const planBlocks = (deps: ScopedDeps) =>
  deps.db.select({ n: count() }).from(scheduleBlocks).innerJoin(schedules, eq(schedules.id, scheduleBlocks.scheduleId)).where(scopeOf(deps).day());

export function scopeOf(deps: Pick<ScopedDeps, "storeId" | "planId">) {
  const plan = deps.planId !== undefined;
  const value = (plan ? deps.planId : deps.storeId) as string;
  return {
    plan,
    /** `where` on a day. */
    day: (): SQL => eq(plan ? schedules.planId : schedules.storeId, value),
    /** `where` on a colour. */
    colour: (): SQL => eq(plan ? scheduleCategories.planId : scheduleCategories.storeId, value),
    /** The owner columns of a new day or colour. */
    owner: (): { storeId: string } | { planId: string } => (plan ? { planId: value } : { storeId: value }),
    /** `store_id` of a child row: null on a plan, where the day alone ties it to the plan. */
    child: (): string | null => (plan ? null : value),
    /** `store_id = scope` on a child table, or nothing on a plan (row-level security and the day filter pin it). */
    on: (column: AnyPgColumn): SQL | undefined => (plan ? undefined : eq(column, value)),
    /** The same, as raw SQL for `bulkUpdate`. */
    storeSql: () => (plan ? null : value),
    dayIndex: plan ? PLAN_DAY_INDEX : "schedules_store_day",
    nameIndex: plan ? PLAN_NAME_INDEX : "schedule_categories_store_name_unique",
  };
}
