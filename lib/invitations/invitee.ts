// The account an invitation is shown in (spec 0.7.2a §2, §3.1): the one that has the invited
// email when the invitation is sent. Used inside the send statements themselves (store and
// company), so the lookup and the insert are one statement. No account yet → null, and the
// invitation stays a link only (accounts made later wait for verified email, 0.8.4).
//
// `user.email` is unique but its index is case-sensitive; Better Auth lowercases on sign-up,
// so `limit 1` only guards a hand-written mixed-case pair.

import "server-only";

import { sql, type SQL } from "drizzle-orm";

/** A scalar subquery: the id of the account whose email is `email` (already lowercased), or null. */
export function inviteeIdSql(email: string): SQL {
  return sql`(select u.id from "user" u where lower(u.email) = ${email}::text order by u.created_at limit 1)`;
}
