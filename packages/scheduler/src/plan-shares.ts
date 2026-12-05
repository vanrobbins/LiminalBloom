// Who a plan is shared with (0.8.4 spec Part B §7.1). A share is an address and a role; it attaches to an account
// (`user_id`) only when that account's address is confirmed, so an unconfirmed sign-up cannot read a plan by claiming
// the address. Owner connection, explicit checks (see plans.ts). No `server-only`: lib/auth.ts imports `attachShares`.

import { and, eq, sql } from "drizzle-orm";

import type { Db } from "@liminal-bloom/db";
import { user } from "@liminal-bloom/db/auth-schema";

import { MAX_PLAN_SHARES } from "./limits";
import { cleanEmail, planAccess, type PlanResult, type ShareRole } from "./plans";
import { schedulePlans, schedulePlanShares } from "./schema";

const ok: PlanResult = { ok: true };
const fail = (error: Extract<PlanResult, { ok: false }>["error"]): PlanResult => ({ ok: false, error });
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validRole = (role: string): role is ShareRole => role === "editor" || role === "viewer";

/**
 * Owner only. The answer is the same whether or not an account has the address (nothing says who is registered); an
 * existing confirmed account is attached at once, any other address waits for `attachShares`. Sharing again changes the role.
 */
export async function sharePlan(db: Db, planId: string, userId: string, input: { email: string; role: string }): Promise<PlanResult> {
  if ((await planAccess(db, planId, userId)) !== "owner") return fail("forbidden");
  const email = cleanEmail(input.email);
  if (!validEmail(email) || !validRole(input.role)) return fail("invalid");
  const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (owner && owner.email.toLowerCase() === email) return fail("self");
  const [existing] = await db.select({ email: schedulePlanShares.email }).from(schedulePlanShares).where(and(eq(schedulePlanShares.planId, planId), eq(schedulePlanShares.email, email)));
  if (!existing) {
    const shares = await db.select({ email: schedulePlanShares.email }).from(schedulePlanShares).where(eq(schedulePlanShares.planId, planId));
    if (shares.length >= MAX_PLAN_SHARES) return fail("limit");
  }
  await db
    .insert(schedulePlanShares)
    .values({ planId, email, role: input.role })
    .onConflictDoUpdate({ target: [schedulePlanShares.planId, schedulePlanShares.email], set: { role: input.role } });
  // Only a confirmed account's own address attaches.
  await db.execute(sql`
    update schedule_plan_shares s set user_id = u.id
    from "user" u
    where s.plan_id = ${planId}::uuid and s.email = ${email} and lower(u.email) = s.email and u.email_verified and s.user_id is null`);
  await db.update(schedulePlans).set({ updatedAt: new Date() }).where(eq(schedulePlans.id, planId));
  return ok;
}

/** Owner only: editor or viewer for an address already shared. */
export async function changeShare(db: Db, planId: string, userId: string, input: { email: string; role: string }): Promise<PlanResult> {
  if ((await planAccess(db, planId, userId)) !== "owner") return fail("forbidden");
  if (!validRole(input.role)) return fail("invalid");
  const changed = await db
    .update(schedulePlanShares)
    .set({ role: input.role })
    .where(and(eq(schedulePlanShares.planId, planId), eq(schedulePlanShares.email, cleanEmail(input.email))))
    .returning({ email: schedulePlanShares.email });
  return changed.length ? ok : fail("missing");
}

/** Owner only. */
export async function removeShare(db: Db, planId: string, userId: string, email: string): Promise<PlanResult> {
  if ((await planAccess(db, planId, userId)) !== "owner") return fail("forbidden");
  await db.delete(schedulePlanShares).where(and(eq(schedulePlanShares.planId, planId), eq(schedulePlanShares.email, cleanEmail(email))));
  return ok;
}

/** Attach the shares waiting for this account's address, once the address is confirmed. The address is read from the row, not the argument. */
export async function attachShares(db: Db, account: { id: string }): Promise<void> {
  await db.execute(sql`
    update schedule_plan_shares s set user_id = u.id
    from "user" u
    where u.id = ${account.id}::text and u.email_verified and lower(u.email) = s.email and s.user_id is null`);
}
