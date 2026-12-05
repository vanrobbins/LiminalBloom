// Attach waiting invitations to a freshly confirmed address (0.8.4 spec 4.3). The hook `onEmailVerified` in lib/auth.ts
// calls this once Better Auth marks the address confirmed. One guarded statement per kind: only a pending, unexpired,
// not-yet-attached invitation whose address is this account's own, and only while the account's email is confirmed.

// No `server-only`: lib/auth.ts imports this, and the Better Auth CLI loads that file outside Next.js.

import { sql } from "drizzle-orm";

import { db } from "@/db";

export async function attachInvitations(user: { id: string; email: string }): Promise<void> {
  // The address comes from the account row, not the argument, so a stale or forged value attaches nothing.
  await db.execute(sql`
    update invitation i set invitee_id = u.id
    from "user" u
    where u.id = ${user.id}::text and u.email_verified and lower(i.email) = lower(u.email)
      and i.invitee_id is null and i.status = 'pending' and i.expires_at > (now() at time zone 'utc')`);
  await db.execute(sql`
    update company_invitations ci set invitee_id = u.id
    from "user" u
    where u.id = ${user.id}::text and u.email_verified and lower(ci.email) = lower(u.email)
      and ci.invitee_id is null and ci.status = 'pending' and ci.expires_at > now()`);
}
