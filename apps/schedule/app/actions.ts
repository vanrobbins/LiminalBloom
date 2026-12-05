// The schedule list's actions: create, rename and delete a personal schedule. Each one checks the signed-in
// user, takes a hit from the 10-an-hour limit, then calls the scheduler package on the owner connection.

"use server";

import { revalidatePath } from "next/cache";

import { createPlan, deletePlan, renamePlan } from "@liminal-bloom/scheduler/plans";
import type { PlanError } from "@liminal-bloom/scheduler/plans";
import { appRules } from "@liminal-bloom/services/limit-rules";

import { limiter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export type PlanActionResult = { ok: true; id?: string } | { ok: false; error: string };

const WORDS: Record<PlanError, string> = {
  invalid: "Use a name of 1 to 60 characters and a time zone from the list.",
  limit: "You can own up to 20 schedules. Delete one first.",
  forbidden: "Only the owner can do that.",
  self: "That is your own schedule.",
  missing: "That schedule is gone.",
  conflict: "Someone else changed this schedule. Reload the page and try again.",
};
const LIMITED = "You have changed schedules a lot this hour. Try again in a few minutes.";

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Sign-in, then the limit; null means go ahead. */
async function gate(): Promise<{ userId: string } | { refusal: PlanActionResult }> {
  const { user } = await requireUser("/");
  const hit = await limiter.limit(user.id, appRules.planEditHour);
  return hit.ok ? { userId: user.id } : { refusal: { ok: false, error: LIMITED } };
}

function finish(result: { ok: true; id?: string } | { ok: false; error: PlanError }): PlanActionResult {
  if (!result.ok) return { ok: false, error: WORDS[result.error] };
  revalidatePath("/");
  return { ok: true, id: result.id };
}

export async function createSchedule(input: { name: string; timeZone: string }): Promise<PlanActionResult> {
  const gated = await gate();
  if ("refusal" in gated) return gated.refusal;
  return finish(await createPlan(getDb(), gated.userId, { name: text(input?.name), timeZone: text(input?.timeZone) }));
}

export async function renameSchedule(input: { id: string; name: string; timeZone: string; version?: number }): Promise<PlanActionResult> {
  const gated = await gate();
  if ("refusal" in gated) return gated.refusal;
  return finish(await renamePlan(getDb(), text(input?.id), gated.userId, { name: text(input?.name), timeZone: text(input?.timeZone), ...(Number.isInteger(input?.version) && { version: input.version }) }));
}

export async function deleteSchedule(input: { id: string }): Promise<PlanActionResult> {
  const gated = await gate();
  if ("refusal" in gated) return gated.refusal;
  return finish(await deletePlan(getDb(), text(input?.id), gated.userId));
}
