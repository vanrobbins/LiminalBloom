// Personal schedules and who may open them (0.8.4 spec Part B §7.1-7.2). The plan and share tables have no policy for
// the app role (0040): every function here runs on the owner connection and checks the acting user itself. No
// `server-only`: attach.ts is imported by lib/auth.ts, which the Better Auth CLI loads outside Next.js.

import { and, eq, sql } from "drizzle-orm";

import type { Db } from "@liminal-bloom/db";

import { MAX_OWNED_PLANS } from "./limits";
import { schedulePlans, schedulePlanShares } from "./schema";

export type PlanRole = "owner" | "editor" | "viewer";
export type ShareRole = "editor" | "viewer";
export type PlanError = "forbidden" | "invalid" | "limit" | "self" | "missing";
export type PlanResult = { ok: true } | { ok: false; error: PlanError };
const ok: PlanResult = { ok: true };
const fail = (error: PlanError): PlanResult => ({ ok: false, error });

export const cleanEmail = (email: string) => email.trim().toLowerCase();
const validZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone.length > 0;
  } catch {
    return false;
  }
};
const validName = (name: string) => name.trim().length >= 1 && name.trim().length <= 60;

/** What `userId` is to the plan: its owner, an editor or viewer it was shared with, or null (also for a missing plan). */
export async function planAccess(db: Db, planId: string, userId: string): Promise<PlanRole | null> {
  const [plan] = await db.select({ ownerId: schedulePlans.ownerId }).from(schedulePlans).where(eq(schedulePlans.id, planId));
  if (!plan) return null;
  if (plan.ownerId === userId) return "owner";
  const [share] = await db
    .select({ role: schedulePlanShares.role })
    .from(schedulePlanShares)
    .where(and(eq(schedulePlanShares.planId, planId), eq(schedulePlanShares.userId, userId)));
  return share ? (share.role as ShareRole) : null;
}

export type PlanListing = { id: string; name: string; timeZone: string; days: number; role: PlanRole; updatedAt: Date };

/** The plans a person owns and the ones shared with them, newest change first. */
export async function listPlans(db: Db, userId: string): Promise<PlanListing[]> {
  const days = sql<number>`(select count(*)::int from schedules d where d.plan_id = schedule_plans.id)`;
  const cols = { id: schedulePlans.id, name: schedulePlans.name, timeZone: schedulePlans.timeZone, updatedAt: schedulePlans.updatedAt, days };
  const owned = await db.select(cols).from(schedulePlans).where(eq(schedulePlans.ownerId, userId));
  const shared = await db
    .select({ ...cols, role: schedulePlanShares.role })
    .from(schedulePlanShares)
    .innerJoin(schedulePlans, eq(schedulePlans.id, schedulePlanShares.planId))
    .where(eq(schedulePlanShares.userId, userId));
  const all: PlanListing[] = [...owned.map((p) => ({ ...p, role: "owner" as const })), ...shared.map((p) => ({ ...p, role: p.role as ShareRole }))];
  return all.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function createPlan(db: Db, userId: string, input: { name: string; timeZone: string }): Promise<PlanResult & { id?: string }> {
  if (!validName(input.name) || !validZone(input.timeZone)) return fail("invalid");
  const owned = await db.select({ id: schedulePlans.id }).from(schedulePlans).where(eq(schedulePlans.ownerId, userId));
  if (owned.length >= MAX_OWNED_PLANS) return fail("limit");
  const [row] = await db.insert(schedulePlans).values({ ownerId: userId, name: input.name.trim(), timeZone: input.timeZone }).returning({ id: schedulePlans.id });
  return { ok: true, id: row.id };
}

/** Owner only: the name, the time zone, or both. */
export async function renamePlan(db: Db, planId: string, userId: string, input: { name?: string; timeZone?: string }): Promise<PlanResult> {
  if ((await planAccess(db, planId, userId)) !== "owner") return fail("forbidden");
  if ((input.name !== undefined && !validName(input.name)) || (input.timeZone !== undefined && !validZone(input.timeZone))) return fail("invalid");
  await db
    .update(schedulePlans)
    .set({ updatedAt: new Date(), ...(input.name !== undefined && { name: input.name.trim() }), ...(input.timeZone !== undefined && { timeZone: input.timeZone }) })
    .where(eq(schedulePlans.id, planId));
  return ok;
}

/** Owner only. The days, colours and shares go with it (foreign keys cascade). */
export async function deletePlan(db: Db, planId: string, userId: string): Promise<PlanResult> {
  if ((await planAccess(db, planId, userId)) !== "owner") return fail("forbidden");
  await db.delete(schedulePlans).where(eq(schedulePlans.id, planId));
  return ok;
}

/** A person leaves a plan shared with them. The owner has no share to leave. */
export async function leavePlan(db: Db, planId: string, userId: string): Promise<PlanResult> {
  await db.delete(schedulePlanShares).where(and(eq(schedulePlanShares.planId, planId), eq(schedulePlanShares.userId, userId)));
  return ok;
}
