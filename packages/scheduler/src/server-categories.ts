// A store's colours (spec §5.3): each changed row is guarded by its own version; the store keeps up to 24.

import "server-only";

import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { conflictLabel, isDuplicateId, isDuplicateOf } from "./conflict";
import { MAX_CATEGORIES } from "./limits";
import type { Category } from "./model";
import { scheduleCategories } from "./schema";
import { scopeOf } from "./scope";
import { categoriesChange } from "./schemas";
import { guarded } from "./server-order";
import { categoryQuery, runRows, toCategories } from "./server-read";
import type { CategoriesResult, Queries, ScopedDeps } from "./server-types";

const label = (id: string) => `schedule_category:${id}`;
const mine = (deps: ScopedDeps, id: string) => and(eq(scheduleCategories.id, id), scopeOf(deps).colour());
const reload = async (deps: ScopedDeps) => toCategories((await runRows(deps, [categoryQuery(deps)]))[0]);

export async function saveCategories(deps: ScopedDeps, input: unknown): Promise<CategoriesResult> {
  if (!(await deps.canEdit())) return { ok: false, reason: "forbidden" };
  const parsed = categoriesChange.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message ?? "Couldn't save the colours." };
  const { upserts, deletes } = parsed.data;
  const scope = scopeOf(deps);

  const current = await reload(deps);
  const gone = new Set(deletes.map((d) => d.id));
  const inserts = upserts.filter((u) => u.expectedVersion === null);
  const updates = upserts.filter((u) => u.expectedVersion !== null);
  const known = new Map(current.map((c) => [c.id, c]));
  if (inserts.some((u) => known.has(u.id))) return { ok: false, reason: "conflict", categories: current };
  if (current.filter((c) => !gone.has(c.id)).length + inserts.length > MAX_CATEGORIES) return { ok: false, reason: "refused", message: `A ${scope.plan ? "schedule" : "store"} keeps up to ${MAX_CATEGORIES} colours.` };
  const after = [...current.filter((c) => !gone.has(c.id) && !updates.some((u) => u.id === c.id)), ...upserts];
  if (new Set(after.map((c) => c.name.trim().toLowerCase())).size !== after.length) return { ok: false, reason: "refused", message: "Two colours can't share a name." };

  // Deletes first, so a name they free can be taken in the same save.
  const statements: BatchItem<"pg">[] = [
    ...deletes.map((d) => guarded(deps, deps.db.delete(scheduleCategories).where(and(mine(deps, d.id), eq(scheduleCategories.version, d.expectedVersion))).returning({ id: scheduleCategories.id }), label(d.id))),
    ...updates.map((u) =>
      guarded(deps, deps.db.update(scheduleCategories).set({ name: u.name, hue: u.hue, position: u.position, version: sql`${scheduleCategories.version} + 1`, updatedAt: new Date() })
        .where(and(mine(deps, u.id), eq(scheduleCategories.version, u.expectedVersion as number))).returning({ id: scheduleCategories.id }), label(u.id)),
    ),
  ];
  if (inserts.length) statements.push(deps.db.insert(scheduleCategories).values(inserts.map((u) => ({ id: u.id, ...scope.owner(), name: u.name, hue: u.hue, position: u.position }))));
  if (statements.length === 0) return { ok: true, categories: current };

  try {
    await deps.run(statements as unknown as Queries);
  } catch (error) {
    if (conflictLabel(error)?.startsWith("schedule_category:") || isDuplicateId(error)) return { ok: false, reason: "conflict", categories: await reload(deps) };
    if (isDuplicateOf(error, scope.nameIndex)) return { ok: false, reason: "refused", message: "Two colours can't share a name." };
    throw error;
  }
  const saved: Category[] = [
    ...current.filter((c) => !gone.has(c.id) && !updates.some((u) => u.id === c.id)),
    ...updates.map((u) => ({ id: u.id, name: u.name, hue: u.hue, position: u.position, version: (u.expectedVersion as number) + 1 })),
    ...inserts.map((u) => ({ id: u.id, name: u.name, hue: u.hue, position: u.position, version: 1 })),
  ];
  return { ok: true, categories: saved.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)) };
}
