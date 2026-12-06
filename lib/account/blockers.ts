// Why an account cannot be deleted yet (0.8.10.5): read for the message, and the same four tests are repeated inside the delete
// statement (delete.ts), so a change between the read and the write cannot slip through. A paused store counts; a company store
// never blocks (the company runs it). Up to three names of each kind.

import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";

import { NO_BLOCKERS, type Blockers } from "./delete-rules";

/** SQL: the standalone stores (no company) of `u` where u is the only Store Manager and someone else is a member. Column `name`. */
const onlyManagerOf = (userId: SQL | string) => sql`
  select o.id, o.name from organization o
  join member m on m.organization_id = o.id and m.user_id = ${userId}
  join role_definitions r on r.store_id = o.id and r.id = m.role_id and r.builtin = 'store_manager'
  where not exists (select 1 from store_profiles sp where sp.store_id = o.id and sp.company_id is not null)
    and (select count(*) from member m2 join role_definitions r2 on r2.store_id = o.id and r2.id = m2.role_id and r2.builtin = 'store_manager' where m2.organization_id = o.id) = 1
    and exists (select 1 from member m3 where m3.organization_id = o.id and m3.user_id <> ${userId})`;

const onlyMemberOf = (userId: SQL | string) => sql`
  select o.id, o.name from organization o
  join member m on m.organization_id = o.id and m.user_id = ${userId}
  where not exists (select 1 from store_profiles sp where sp.store_id = o.id and sp.company_id is not null)
    and (select count(*) from member m2 where m2.organization_id = o.id) = 1`;

const lastAdminIs = (userId: SQL | string) => sql`exists (select 1 from platform_admins where user_id = ${userId}) and (select count(*) from platform_admins) = 1`;

/** The three tests as one boolean expression over the `user` row `u` (for the delete statement): true when something blocks. */
export function blockedSql(userAlias: string): SQL {
  const id = sql.raw(`${userAlias}.id`);
  return sql`(exists (select 1 from companies where owner_user_id = ${id}) or exists (${onlyManagerOf(id)}) or exists (${onlyMemberOf(id)}) or (${lastAdminIs(id)}))`;
}

type Names = { rows: { name: string }[] };
const names = (result: unknown) => (result as Names).rows.map((r) => r.name);

export async function accountBlockers(userId: string): Promise<Blockers> {
  const [owns, onlyManager, onlyMember, admin, paused] = await Promise.all([
    db.execute(sql`select name from companies where owner_user_id = ${userId} order by name limit 3`),
    db.execute(sql`select name from (${onlyManagerOf(userId)}) t order by name limit 3`),
    db.execute(sql`select name from (${onlyMemberOf(userId)}) t order by name limit 3`),
    db.execute(sql`select (${lastAdminIs(userId)}) as last`),
    db.execute(sql`select t.name from (${onlyManagerOf(userId)} union ${onlyMemberOf(userId)}) t join store_suspensions s on s.store_id = t.id`),
  ]);
  return { ...NO_BLOCKERS, owns: names(owns), onlyManager: names(onlyManager), onlyMember: names(onlyMember), lastAdmin: Boolean((admin.rows[0] as { last: boolean } | undefined)?.last), paused: names(paused) };
}
