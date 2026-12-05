// The server side of the schedule (spec §5.3): save one day, whatever the browser sent. Every write starts with
// `deps.canEdit()`, read from the database in the same request; the app's action checks the switch before this runs, and
// this is the check that stays when another app calls the package. One version guards a day: the save's first statement
// bumps it and raises if another save got there first, which rolls the whole batch back.

import "server-only";

import { applyChanges } from "./apply";
import { conflictLabel, isDuplicateId } from "./conflict";
import type { DayChanges } from "./diff";
import { MAX_PLAN_BLOCKS } from "./limits";
import { planBlocks } from "./scope";
import { dayChange } from "./schemas";
import { loadDay, loadDayWithCategories, runRows } from "./server-read";
import { saveStatements } from "./server-order";
import type { Queries, SaveResult, ScopedDeps } from "./server-types";
import { validate } from "./validate";

export { scopeOf } from "./scope";
export { createDay, deleteDay } from "./server-days";
export { saveCategories } from "./server-categories";
export { assembleDays, dayQueries, loadDay, loadWeek, loadWeekQueries } from "./server-read";
export type { CategoriesResult, CreateResult, DeleteResult, PlanDeps, Queries, SaveResult, ScheduleDeps, ScopedDeps } from "./server-types";

const NOT_MEMBER = "That person isn't in this store.";
const NOT_TASK = "That task isn't in this store.";
const PLAN_PEOPLE = "People on a personal schedule can't be linked to accounts.";
const PLAN_FULL = `A schedule holds up to ${MAX_PLAN_BLOCKS} blocks.`;
const BAD_LINK = "A task link points at a block that isn't on this day.";

export async function saveDay(deps: ScopedDeps, input: unknown): Promise<SaveResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = dayChange.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", issues: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const { dayId, expectedVersion, ...rest } = parsed.data;
  const { day: current, categories } = await loadDayWithCategories(deps, dayId);
  if (!current) return { ok: false, reason: "gone" };
  if (current.version !== expectedVersion) return { ok: false, reason: "conflict", day: current };

  // A block may still name a colour that was deleted since the editor opened: it saves uncoloured, never as a foreign key error.
  const colours = new Set(categories.map((c) => c.id));
  const change: DayChanges = { ...rest, blocks: { ...rest.blocks, upserts: rest.blocks.upserts.map((b) => (b.categoryId && !colours.has(b.categoryId) ? { ...b, categoryId: null } : b)) } };

  // A person new to the day may name a store member (checked here, never trusted); the name is the member's own.
  const known = new Map(current.people.map((p) => [p.id, p.userId]));
  const asked = [...new Set(change.people.upserts.filter((p) => p.userId !== null && known.get(p.id) !== p.userId).map((p) => p.userId as string))];
  // A personal plan names people by hand: no member link, so nothing to look up.
  if (deps.planId !== undefined && asked.length > 0) return { ok: false, reason: "refused", message: PLAN_PEOPLE };
  const names = asked.length > 0 ? await deps.members.check(asked) : new Map<string, string>();
  if (asked.some((id) => !names.has(id))) return { ok: false, reason: "refused", message: NOT_MEMBER };

  const next = applyChanges(current, change, names);
  const issues = validate(next);
  if (issues.length > 0) return { ok: false, reason: "invalid", issues: [...new Set(issues.map((i) => i.message))] };

  if (deps.planId !== undefined && next.blocks.length > current.blocks.length) {
    const [[total]] = (await runRows(deps, [planBlocks(deps)])) as { n: number }[][];
    if ((total?.n ?? 0) + next.blocks.length - current.blocks.length > MAX_PLAN_BLOCKS) return { ok: false, reason: "refused", message: PLAN_FULL };
  }

  const { adds, removes } = change.links;
  // A link is pinned to this day: its block is one the day has or the save adds.
  const onDay = new Set([...current.blocks.map((b) => b.id), ...change.blocks.upserts.map((b) => b.id)]);
  if ([...adds, ...removes].some((l) => !onDay.has(l.blockId))) return { ok: false, reason: "invalid", issues: [BAD_LINK] };
  if (adds.length + removes.length > 0 && !deps.links) return { ok: false, reason: "refused", message: NOT_TASK };
  if (adds.length > 0 && !(await deps.links?.check([...new Set(adds.map((l) => l.taskId))]))) return { ok: false, reason: "refused", message: NOT_TASK };

  try {
    await deps.run(saveStatements(deps, current, next, change) as unknown as Queries);
  } catch (error) {
    if (conflictLabel(error) === `schedule:${dayId}` || isDuplicateId(error)) {
      const latest = await loadDay(deps, dayId);
      return latest ? { ok: false, reason: "conflict", day: latest } : { ok: false, reason: "gone" };
    }
    throw error;
  }
  return { ok: true, version: current.version + 1 };
}
