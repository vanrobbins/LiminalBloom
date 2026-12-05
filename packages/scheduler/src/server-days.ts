// Making and deleting a day (spec §5.3). Both start with `deps.canEdit()`.

import "server-only";

import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { conflictLabel, isDuplicateOf } from "./conflict";
import { dayRef, newDay } from "./schemas";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, scheduleSlots, schedules } from "./schema";
import { guarded } from "./server-order";
import { assembleDays, dayQueries, loadDay, runRows } from "./server-read";
import type { CreateResult, DeleteResult, Queries, ScheduleDeps } from "./server-types";

/** A store's first colours (spec §5.4): hues chosen so neighbours differ. */
export const DEFAULT_CATEGORIES = [
  { name: "Connect", hue: 210 }, { name: "Set", hue: 150 }, { name: "Refold", hue: 30 },
  { name: "Process", hue: 280 }, { name: "Support", hue: 340 }, { name: "Break", hue: 90 },
] as const;

const newId = () => globalThis.crypto.randomUUID();

/** A new day: blank, or a copy of another day's times and people (and blocks, without task links). */
export async function createDay(deps: ScheduleDeps, input: unknown): Promise<CreateResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = newDay.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message ?? "That isn't a date." };
  const { day, copyFrom, blocksToo } = parsed.data;
  const { storeId } = deps;

  const lookup: BatchItem<"pg">[] = [
    deps.db.select({ id: schedules.id }).from(schedules).where(and(eq(schedules.storeId, storeId), eq(schedules.day, day))),
    deps.db.select({ id: scheduleCategories.id }).from(scheduleCategories).where(eq(scheduleCategories.storeId, storeId)).limit(1),
    ...(copyFrom ? dayQueries(deps, and(eq(schedules.storeId, storeId), eq(schedules.id, copyFrom))) : []),
  ];
  const [taken, categories, ...source] = await runRows(deps, lookup);
  if (taken.length > 0) return { ok: false, reason: "exists", dayId: (taken[0] as { id: string }).id };
  const from = copyFrom ? assembleDays(source)[0] : undefined;
  if (copyFrom && !from) return { ok: false, reason: "gone" };

  const id = newId();
  const statements: BatchItem<"pg">[] = [deps.db.insert(schedules).values({ id, storeId, day, createdByName: deps.actorName })];
  // Two first days made at once may both insert the defaults: the second finds each name taken and skips it.
  if (categories.length === 0) statements.push(deps.db.insert(scheduleCategories).values(DEFAULT_CATEGORIES.map((c, position) => ({ storeId, ...c, position }))).onConflictDoNothing());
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
    if (!isDuplicateOf(error, "schedules_store_day")) throw error;
    const [again] = await runRows(deps, [deps.db.select({ id: schedules.id }).from(schedules).where(and(eq(schedules.storeId, storeId), eq(schedules.day, day)))]);
    if (again.length > 0) return { ok: false, reason: "exists", dayId: (again[0] as { id: string }).id };
    throw error;
  }
  return { ok: true, dayId: id, version: 1 };
}

/** Deletes a day and, by cascade, everything in it. Guarded by the day's version. */
export async function deleteDay(deps: ScheduleDeps, input: unknown): Promise<DeleteResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = dayRef.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "gone" };
  const { dayId, expectedVersion } = parsed.data;
  const current = await loadDay(deps, dayId);
  if (!current) return { ok: false, reason: "gone" };
  if (current.version !== expectedVersion) return { ok: false, reason: "conflict", day: current };
  try {
    await deps.run([
      guarded(deps, deps.db.delete(schedules).where(and(eq(schedules.id, dayId), eq(schedules.storeId, deps.storeId), eq(schedules.version, expectedVersion))).returning({ id: schedules.id }), `schedule:${dayId}`),
    ]);
  } catch (error) {
    if (conflictLabel(error) === `schedule:${dayId}`) return { ok: false, reason: "conflict", day: await loadDay(deps, dayId) };
    throw error;
  }
  return { ok: true };
}
