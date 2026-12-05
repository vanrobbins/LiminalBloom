// Making and deleting a day (spec §5.3). Both start with `deps.canEdit()`.

import "server-only";

import { and, count, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { conflictLabel, isDuplicateOf } from "./conflict";
import { MAX_PLAN_BLOCKS, MAX_PLAN_DAYS } from "./limits";
import { planBlocks, scopeOf } from "./scope";
import { dayRef, newDay } from "./schemas";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, scheduleSlots, schedules } from "./schema";
import { guarded } from "./server-order";
import { assembleDays, dayQueries, loadDay, runRows } from "./server-read";
import type { CreateResult, DeleteResult, Queries, ScopedDeps } from "./server-types";

/** A store's first colours (spec §5.4): hues chosen so neighbours differ. */
export const DEFAULT_CATEGORIES = [
  { name: "Connect", hue: 210 }, { name: "Set", hue: 150 }, { name: "Refold", hue: 30 },
  { name: "Process", hue: 280 }, { name: "Support", hue: 340 }, { name: "Break", hue: 90 },
] as const;

const newId = () => globalThis.crypto.randomUUID();

/** A new day: blank, or a copy of another day's times and people (and blocks, without task links). */
export async function createDay(deps: ScopedDeps, input: unknown): Promise<CreateResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = newDay.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message ?? "That isn't a date." };
  const { day, copyFrom, blocksToo } = parsed.data;
  const scope = scopeOf(deps);
  const storeId = scope.child();

  const lookup: BatchItem<"pg">[] = [
    deps.db.select({ id: schedules.id }).from(schedules).where(and(scope.day(), eq(schedules.day, day))),
    deps.db.select({ id: scheduleCategories.id }).from(scheduleCategories).where(scope.colour()).limit(1),
    ...(copyFrom ? dayQueries(deps, and(scope.day(), eq(schedules.id, copyFrom))) : []),
  ];
  // A plan's day count rides last in the same batch.
  if (scope.plan) lookup.push(deps.db.select({ n: count() }).from(schedules).where(scope.day()), planBlocks(deps));
  const rows = [...(await runRows(deps, lookup))];
  const [planBlockCount, planDays] = scope.plan ? [rows.pop(), rows.pop()].map((r) => (r as { n: number }[])[0]?.n ?? 0) : [0, 0];
  const [taken, categories, ...source] = rows;
  if (taken.length > 0) return { ok: false, reason: "exists", dayId: (taken[0] as { id: string }).id };
  if (scope.plan && planDays >= MAX_PLAN_DAYS) return { ok: false, reason: "refused", message: `A schedule holds up to ${MAX_PLAN_DAYS} days.` };
  const from = copyFrom ? assembleDays(source)[0] : undefined;
  if (copyFrom && !from) return { ok: false, reason: "gone" };
  if (scope.plan && blocksToo && from && planBlockCount + from.blocks.length > MAX_PLAN_BLOCKS) return { ok: false, reason: "refused", message: `A schedule holds up to ${MAX_PLAN_BLOCKS} blocks.` };

  const id = newId();
  const statements: BatchItem<"pg">[] = [deps.db.insert(schedules).values({ id, ...scope.owner(), day, createdByName: deps.actorName })];
  // Two first days made at once may both insert the defaults: the second finds each name taken and skips it.
  if (categories.length === 0) statements.push(deps.db.insert(scheduleCategories).values(DEFAULT_CATEGORIES.map((c, position) => ({ ...scope.owner(), ...c, position }))).onConflictDoNothing());
  if (from) {
    const slotIds = new Map(from.slots.map((s) => [s.id, newId()]));
    const personIds = new Map(from.people.map((p) => [p.id, newId()]));
    const blockIds = new Map(from.blocks.map((b) => [b.id, newId()]));
    if (from.slots.length) statements.push(deps.db.insert(scheduleSlots).values(from.slots.map((s) => ({ id: slotIds.get(s.id), storeId, scheduleId: id, startsAt: s.startsAt, endsAt: s.endsAt }))));
    if (from.people.length) statements.push(deps.db.insert(schedulePeople).values(from.people.map((p) => ({ id: personIds.get(p.id), storeId, scheduleId: id, name: p.name, roleLabel: p.roleLabel, userId: p.userId, arrivesAt: p.arrivesAt, position: p.position }))));
    if (blocksToo && from.blocks.length) {
      statements.push(deps.db.insert(scheduleBlocks).values(from.blocks.map((b) => ({ id: blockIds.get(b.id), storeId, scheduleId: id, startSlotId: slotIds.get(b.startSlotId) as string, span: b.span, label: b.label, note: b.note, categoryId: b.categoryId, wholeTeam: b.wholeTeam }))));
      const pairs = from.blocks.flatMap((b) => b.personIds.map((p) => ({ storeId, blockId: blockIds.get(b.id) as string, personId: personIds.get(p) as string })));
      if (pairs.length) statements.push(deps.db.insert(scheduleBlockPeople).values(pairs));
    }
  }
  try {
    await deps.run(statements as unknown as Queries);
  } catch (error) {
    if (!isDuplicateOf(error, scope.dayIndex)) throw error;
    const [again] = await runRows(deps, [deps.db.select({ id: schedules.id }).from(schedules).where(and(scope.day(), eq(schedules.day, day)))]);
    if (again.length > 0) return { ok: false, reason: "exists", dayId: (again[0] as { id: string }).id };
    throw error;
  }
  return { ok: true, dayId: id, version: 1 };
}

/** Deletes a day and, by cascade, everything in it. Guarded by the day's version. */
export async function deleteDay(deps: ScopedDeps, input: unknown): Promise<DeleteResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = dayRef.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "gone" };
  const { dayId, expectedVersion } = parsed.data;
  const current = await loadDay(deps, dayId);
  if (!current) return { ok: false, reason: "gone" };
  if (current.version !== expectedVersion) return { ok: false, reason: "conflict", day: current };
  try {
    await deps.run([
      guarded(deps, deps.db.delete(schedules).where(and(eq(schedules.id, dayId), scopeOf(deps).day(), eq(schedules.version, expectedVersion))).returning({ id: schedules.id }), `schedule:${dayId}`),
    ]);
  } catch (error) {
    if (conflictLabel(error) === `schedule:${dayId}`) return { ok: false, reason: "conflict", day: await loadDay(deps, dayId) };
    throw error;
  }
  return { ok: true };
}
