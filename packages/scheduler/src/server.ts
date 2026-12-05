// The server side of the schedule (spec §5.3): save one day, whatever the browser sent. Every write starts with
// `deps.canEdit()`, read from the database in the same request; the app's action checks the switch before this runs, and
// this is the check that stays when another app calls the package. One version guards a day: the save's first statement
// bumps it and raises if another save got there first, which rolls the whole batch back.

import "server-only";

import { applyChanges } from "./apply";
import { conflictLabel, isDuplicateId } from "./conflict";
import type { DayChanges } from "./diff";
import { dayChange } from "./schemas";
import { loadDay } from "./server-read";
import { saveStatements } from "./server-order";
import type { Queries, SaveResult, ScheduleDeps } from "./server-types";
import { validate } from "./validate";

export { createDay, deleteDay } from "./server-days";
export { saveCategories } from "./server-categories";
export { loadDay, loadWeek, loadWeekQueries } from "./server-read";
export type { CategoriesResult, CreateResult, DeleteResult, Queries, SaveResult, ScheduleDeps } from "./server-types";

const NOT_MEMBER = "That person isn't in this store.";
const NOT_TASK = "That task isn't in this store.";

export async function saveDay(deps: ScheduleDeps, input: unknown): Promise<SaveResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = dayChange.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", issues: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const { dayId, expectedVersion, ...rest } = parsed.data;
  const change: DayChanges = rest;

  const current = await loadDay(deps, dayId);
  if (!current) return { ok: false, reason: "gone" };
  if (current.version !== expectedVersion) return { ok: false, reason: "conflict", day: current };

  // A person new to the day may name a store member (checked here, never trusted); the name is the member's own.
  const known = new Map(current.people.map((p) => [p.id, p.userId]));
  const asked = [...new Set(change.people.upserts.filter((p) => p.userId !== null && known.get(p.id) !== p.userId).map((p) => p.userId as string))];
  const names = asked.length > 0 ? await deps.members.check(asked) : new Map<string, string>();
  if (asked.some((id) => !names.has(id))) return { ok: false, reason: "refused", message: NOT_MEMBER };

  const next = applyChanges(current, change, names);
  const issues = validate(next);
  if (issues.length > 0) return { ok: false, reason: "invalid", issues: [...new Set(issues.map((i) => i.message))] };

  const { adds, removes } = change.links;
  if (adds.length + removes.length > 0 && !deps.links) return { ok: false, reason: "refused", message: NOT_TASK };
  if (adds.length > 0 && !(await deps.links?.check([...new Set(adds.map((l) => l.taskId))]))) return { ok: false, reason: "refused", message: NOT_TASK };

  try {
    await deps.run(saveStatements(deps, current, next, change) as unknown as Queries);
  } catch (error) {
    if (conflictLabel(error) === `schedule:${dayId}` || isDuplicateId(error)) return { ok: false, reason: "conflict", day: await loadDay(deps, dayId) };
    throw error;
  }
  return { ok: true, version: current.version + 1 };
}
