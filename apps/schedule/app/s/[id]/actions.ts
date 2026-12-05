// A personal schedule's editing actions. Each one: signed-in user -> their role on this plan (owner or editor, else
// refused) -> for saves, the 60-a-minute limit (the key Liminal Bloom's schedule save uses) -> the package with the plan's deps.
// The plan id is the page's own (a bound argument the browser could change), so access is re-read here every time.

"use server";

import { planAccess } from "@liminal-bloom/scheduler/plans";
import {
  createDay as createDayIn, deleteDay as deleteDayIn, saveCategories as saveCategoriesIn, saveDay as saveDayIn,
  type CategoriesResult, type CreateResult, type DeleteResult, type SaveResult,
} from "@liminal-bloom/scheduler/server";
import { appRules } from "@liminal-bloom/services/limits";

import { limiter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { planDeps } from "@/lib/plan-deps";
import { requireUser } from "@/lib/session";

type Gate = { deps: ReturnType<typeof planDeps> } | { reason: "forbidden" | "limited" };

async function gate(planId: unknown, counted = false): Promise<Gate> {
  if (typeof planId !== "string") return { reason: "forbidden" };
  const { user } = await requireUser(`/s/${planId}`);
  const role = await planAccess(getDb(), planId, user.id);
  if (role !== "owner" && role !== "editor") return { reason: "forbidden" };
  if (counted && !(await limiter.limit(`schedule-save:${user.id}`, appRules.scheduleSaveMinute)).ok) return { reason: "limited" };
  return { deps: planDeps(planId, role, { name: user.name || user.email }) };
}

export async function saveDay(planId: string, input: unknown): Promise<SaveResult> {
  const g = await gate(planId, true);
  return "reason" in g ? { ok: false, reason: g.reason } : saveDayIn(g.deps, input);
}

export async function createDay(planId: string, input: unknown): Promise<CreateResult> {
  const g = await gate(planId);
  return "reason" in g ? { ok: false, reason: "forbidden" } : createDayIn(g.deps, input);
}

export async function deleteDay(planId: string, input: unknown): Promise<DeleteResult> {
  const g = await gate(planId);
  return "reason" in g ? { ok: false, reason: "forbidden" } : deleteDayIn(g.deps, input);
}

export async function saveCategories(planId: string, input: unknown): Promise<CategoriesResult> {
  const g = await gate(planId);
  return "reason" in g ? { ok: false, reason: "forbidden" } : saveCategoriesIn(g.deps, input);
}
