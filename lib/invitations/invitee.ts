// The account an invitation is shown in (spec 0.7.2a §2, §3.1): the one that has the invited
// email when the invitation is sent. Used inside the send statements themselves (store and
// company), so the lookup and the insert are one statement. No account yet → null, and the
// invitation stays a link only; an account made later gets it when its email is confirmed
// (lib/invitations/attach.ts, 0.8.4).
//
// `user.email` is unique but its index is case-sensitive; Better Auth lowercases on sign-up,
// so `limit 1` only guards a hand-written mixed-case pair.

import "server-only";

import { servicesFromEnv } from "@liminal-bloom/services/config";
import { sql, type SQL } from "drizzle-orm";

/** Once email exists (mail not off), an invitation reaches an account in the app only through a confirmed address (0.8.4 spec 4.3). */
export const confirmedEmailRequired = (): boolean => servicesFromEnv(process.env).mail !== "off";

/** A scalar subquery: the id of the account whose email is `email` (already lowercased), or null. `verifiedOnly` skips an unconfirmed account. */
export function inviteeIdSql(email: string, opts: { verifiedOnly?: boolean } = { verifiedOnly: confirmedEmailRequired() }): SQL {
  const verified = opts.verifiedOnly ? sql` and u.email_verified` : sql``;
  return sql`(select u.id from "user" u where lower(u.email) = ${email}::text${verified} order by u.created_at limit 1)`;
}
