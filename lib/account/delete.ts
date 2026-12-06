// Deleting an account (0.8.10.5), the database part. ONE transaction: it takes a transaction lock first (account deletes run one at a time,
// so the last two members or admins cannot both pass), then the invitations (any status) and shares addressed to the email or the account go, then one
// statement deletes the `user` row (every key to it cascades or clears: db/user-fks.db.test.ts) only where no blocker holds and, from
// that same delete, records `account_deleted` in platform_events with no name or address (an HMAC of the email, so a repeat is
// recognisable but nothing is readable). A last statement fails while the row is still there, so a blocked delete rolls the whole batch
// back: nothing is removed and no audit row exists for a delete that did not happen.

import "server-only";

import { createHmac } from "node:crypto";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { blockedSql } from "./blockers";

const NOT_DELETED = "division by zero";

export type DeleteAccountOutcome = { status: "deleted" } | { status: "changed" };

/** The HMAC of the lower-cased email with the auth secret: what the audit row keeps instead of the address. */
export function emailHmac(email: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex");
}

export async function deleteAccount(person: { id: string; email: string }, beforeWrite?: () => Promise<void>): Promise<DeleteAccountOutcome> {
  const email = person.email.trim().toLowerCase();
  const label = emailHmac(email);
  // Tests only: the moment between the caller's blocker read and the write.
  await beforeWrite?.();
  try {
    await db.batch([
      // One account delete at a time, so two people deleting together re-read the blockers after the other has committed.
      db.execute(sql`select pg_advisory_xact_lock(hashtext('liminal.account-delete'))`),
      db.execute(sql`delete from invitation where lower(email) = ${email}`),
      db.execute(sql`delete from company_invitations where lower(email) = ${email}`),
      db.execute(sql`delete from schedule_plan_shares where email = ${email} or user_id = ${person.id}`),
      db.execute(sql`
        with del as (delete from "user" u where u.id = ${person.id} and not ${blockedSql("u")} returning u.id)
        insert into platform_events (actor_id, actor_name, action, target_kind, target_id, target_label, reason, detail)
        select null, 'Account holder', 'account_deleted', 'user', ${label}::text, ${label}::text, '', '{}'::jsonb from del`),
      db.execute(sql`select 1 / (length(id) - length(id)) from "user" where id = ${person.id}`),
    ]);
    return { status: "deleted" };
  } catch (error) {
    if (String(error).includes(NOT_DELETED) || String((error as { cause?: unknown }).cause).includes(NOT_DELETED)) return { status: "changed" };
    throw error;
  }
}
