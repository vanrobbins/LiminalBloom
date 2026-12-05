// Reading days (spec §5.5): the queries for the days a condition picks, and the rows shaped into `Day`s.
// A read runs through `deps.run`, so row-level security applies; the store filters are there as well.

import "server-only";

import { and, asc, between, eq, inArray, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import type { Category, Day, Week } from "./model";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, scheduleSlots, schedules } from "./schema";
import type { Queries, ScheduleDeps } from "./server-types";
import { addDays, isDate, weekStartOf } from "./time";

type Rows = readonly unknown[][];

/** Runs a list of queries as one batch and hands back each one's rows. */
export async function runRows(deps: ScheduleDeps, queries: BatchItem<"pg">[]): Promise<Rows> {
  return (await deps.run(queries as unknown as Queries)) as unknown as Rows;
}

/** The queries that read the days `where` picks (a condition on `schedules`): days, slots, people, blocks, block people, links. */
export function dayQueries(deps: ScheduleDeps, where: SQL | undefined): BatchItem<"pg">[] {
  const ids = deps.db.select({ id: schedules.id }).from(schedules).where(where);
  const queries: BatchItem<"pg">[] = [
    deps.db.select().from(schedules).where(where),
    deps.db.select().from(scheduleSlots).where(inArray(scheduleSlots.scheduleId, ids)).orderBy(asc(scheduleSlots.startsAt)),
    deps.db.select().from(schedulePeople).where(inArray(schedulePeople.scheduleId, ids)).orderBy(asc(schedulePeople.position)),
    deps.db.select().from(scheduleBlocks).where(inArray(scheduleBlocks.scheduleId, ids)),
    deps.db
      .select({ blockId: scheduleBlockPeople.blockId, personId: scheduleBlockPeople.personId })
      .from(scheduleBlockPeople)
      .innerJoin(scheduleBlocks, eq(scheduleBlocks.id, scheduleBlockPeople.blockId))
      .where(inArray(scheduleBlocks.scheduleId, ids)),
  ];
  if (deps.links) queries.push(deps.links.select(ids));
  return queries;
}

type Linked = { scheduleId: string; blockId: string; taskId: string };

/** The rows of `dayQueries`, in its order, as days oldest first. */
export function assembleDays(results: Rows): Day[] {
  const [days, slots, people, blocks, blockPeople, links = []] = results as [
    (typeof schedules.$inferSelect)[], (typeof scheduleSlots.$inferSelect)[], (typeof schedulePeople.$inferSelect)[],
    (typeof scheduleBlocks.$inferSelect)[], { blockId: string; personId: string }[], Linked[] | undefined,
  ];
  const peopleOf = new Map<string, string[]>();
  for (const bp of blockPeople) peopleOf.set(bp.blockId, [...(peopleOf.get(bp.blockId) ?? []), bp.personId]);
  const start = new Map(slots.map((s) => [s.id, s.startsAt]));
  return days
    .map((d): Day => ({
      id: d.id,
      day: d.day,
      version: d.version,
      priorities: d.priorities,
      slots: slots.filter((s) => s.scheduleId === d.id).map((s) => ({ id: s.id, startsAt: s.startsAt, endsAt: s.endsAt })),
      people: people
        .filter((p) => p.scheduleId === d.id)
        .map((p) => ({ id: p.id, name: p.name, roleLabel: p.roleLabel, userId: p.userId, arrivesAt: p.arrivesAt, position: p.position })),
      blocks: blocks
        .filter((b) => b.scheduleId === d.id)
        .sort((a, b) => (start.get(a.startSlotId) ?? 0) - (start.get(b.startSlotId) ?? 0) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
        .map((b) => ({
          id: b.id, startSlotId: b.startSlotId, span: b.span, label: b.label, note: b.note, categoryId: b.categoryId,
          wholeTeam: b.wholeTeam, personIds: peopleOf.get(b.id) ?? [],
        })),
      links: links.filter((l) => l.scheduleId === d.id).map((l) => ({ blockId: l.blockId, taskId: l.taskId })),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export const categoryQuery = (deps: ScheduleDeps): BatchItem<"pg"> =>
  deps.db.select().from(scheduleCategories).where(eq(scheduleCategories.storeId, deps.storeId)).orderBy(asc(scheduleCategories.position), asc(scheduleCategories.name));

export const toCategories = (rows: unknown[]): Category[] =>
  (rows as (typeof scheduleCategories.$inferSelect)[]).map((c) => ({ id: c.id, name: c.name, hue: c.hue, position: c.position, version: c.version }));

/** One day by id, or null when it isn't in this store. */
export async function loadDay(deps: ScheduleDeps, dayId: string): Promise<Day | null> {
  return assembleDays(await runRows(deps, dayQueries(deps, and(eq(schedules.storeId, deps.storeId), eq(schedules.id, dayId)))))[0] ?? null;
}

/** One day and the store's colours, read in one batch (a save needs both from the same moment). */
export async function loadDayWithCategories(deps: ScheduleDeps, dayId: string): Promise<{ day: Day | null; categories: Category[] }> {
  const queries = [...dayQueries(deps, and(eq(schedules.storeId, deps.storeId), eq(schedules.id, dayId))), categoryQuery(deps)];
  const results = await runRows(deps, queries);
  return { day: assembleDays(results.slice(0, queries.length - 1))[0] ?? null, categories: toCategories(results[queries.length - 1] ?? []) };
}

/**
 * The queries for the week a date falls in (Monday to Sunday) and the colours, to join the page's own batch;
 * `toWeek` shapes the rows they returned (`from` is where the first of them sits in the combined results).
 */
export function loadWeekQueries(deps: ScheduleDeps, date: string) {
  const start = weekStartOf(isDate(date) ? date : "1970-01-05");
  const week = dayQueries(deps, and(eq(schedules.storeId, deps.storeId), between(schedules.day, start, addDays(start, 6))));
  const queries = [...week, categoryQuery(deps)];
  return {
    queries,
    toWeek: (results: Rows, from = 0): Week => ({
      start,
      days: assembleDays(results.slice(from, from + week.length)),
      categories: toCategories(results[from + week.length] ?? []),
    }),
  };
}

/** The week on its own: one batch. */
export async function loadWeek(deps: ScheduleDeps, date: string): Promise<Week> {
  const { queries, toWeek } = loadWeekQueries(deps, date);
  return toWeek(await runRows(deps, queries));
}
