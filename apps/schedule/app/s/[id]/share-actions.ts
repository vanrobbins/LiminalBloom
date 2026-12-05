// Sharing a personal schedule (0.8.4 spec Part B): share, change a role, remove (owner only) and leave (a sharee).
// Each: signed-in user -> owner check (planAccess) -> 30-an-hour limit -> the package. The answer to a share is the same
// whether or not the address has an account. The email goes out after the response, only for a newly added person and
// within 20 a day per sharer; a mail problem or the cap never fails the share.

"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { leavePlan, planAccess } from "@liminal-bloom/scheduler/plans";
import { changeShare, removeShare, sharePlan } from "@liminal-bloom/scheduler/plan-shares";
import { schedulePlans } from "@liminal-bloom/scheduler/schema";
import { appRules } from "@liminal-bloom/services/limit-rules";
import { scheduleShare } from "@liminal-bloom/services/mail";

import { limiter, mailer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireUser, scheduleUrlFor } from "@/lib/session";

export type ShareResult = { ok: true } | { ok: false; error: string };

const WORDS = {
  invalid: "Enter a valid email address and choose Can edit or Can view.",
  limit: "A schedule can be shared with up to 20 people.",
  forbidden: "Only the owner can do that.",
  self: "That is your own email address.",
  missing: "That person is no longer on the list.",
  conflict: "Someone else changed this. Reload the page and try again.",
} as const;
const LIMITED = "You have changed sharing a lot this hour. Try again in a few minutes.";
const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Sign-in, owner check, limit. */
async function gate(planId: unknown): Promise<{ id: string; user: { id: string; name: string; email: string } } | { refusal: ShareResult }> {
  const { user } = await requireUser(`/s/${planId}`);
  const id = text(planId);
  if ((await planAccess(getDb(), id, user.id)) !== "owner") return { refusal: { ok: false, error: WORDS.forbidden } };
  if (!(await limiter.limit(`plan-share:${user.id}`, appRules.planShareHour)).ok) return { refusal: { ok: false, error: LIMITED } };
  return { id, user };
}

const finish = (id: string, result: { ok: true } | { ok: false; error: keyof typeof WORDS }): ShareResult => {
  if (!result.ok) return { ok: false, error: WORDS[result.error] };
  revalidatePath(`/s/${id}`);
  return { ok: true };
};

function emailShare(to: string, sharer: { id: string; name: string }, planId: string, role: string) {
  after(async () => {
    try {
      if (mailer.mode === "off") return;
      const url = scheduleUrlFor(`/s/${planId}`);
      if (!url) return;
      const [plan] = await getDb().select({ name: schedulePlans.name }).from(schedulePlans).where(eq(schedulePlans.id, planId));
      if (!plan) return;
      // Last, so a share that sends nothing (mail off, no URL) spends none of the daily cap; over it the share stands, unmailed.
      if (!(await limiter.limit(`plan-share-mail:${sharer.id}`, appRules.planShareMailDay)).ok) return;
      await mailer.send(scheduleShare({ to, sharer: sharer.name, schedule: plan.name, role: role === "editor" ? "can edit" : "can view", url }));
    } catch {
      // A mail problem never fails the share.
    }
  });
}

export async function shareSchedule(planId: string, input: { email: string; role: string }): Promise<ShareResult> {
  const g = await gate(planId);
  if ("refusal" in g) return g.refusal;
  const email = text(input?.email);
  const role = text(input?.role);
  const result = await sharePlan(getDb(), g.id, g.user.id, { email, role });
  if (result.ok && result.created) emailShare(email.trim().toLowerCase(), { id: g.user.id, name: g.user.name || g.user.email }, g.id, role);
  return finish(g.id, result);
}

export async function changeShareRole(planId: string, input: { email: string; role: string }): Promise<ShareResult> {
  const g = await gate(planId);
  if ("refusal" in g) return g.refusal;
  return finish(g.id, await changeShare(getDb(), g.id, g.user.id, { email: text(input?.email), role: text(input?.role) }));
}

export async function removeScheduleShare(planId: string, input: { email: string }): Promise<ShareResult> {
  const g = await gate(planId);
  if ("refusal" in g) return g.refusal;
  return finish(g.id, await removeShare(getDb(), g.id, g.user.id, text(input?.email)));
}

/** A sharee leaves: their own share row goes, so the schedule is gone from their list. */
export async function leaveSchedule(planId: string): Promise<ShareResult> {
  const { user } = await requireUser(`/s/${planId}`);
  const id = text(planId);
  await leavePlan(getDb(), id, user.id);
  revalidatePath("/");
  return { ok: true };
}
