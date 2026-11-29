// Database helpers for company-wide-roles.spec.ts (0.7.1d, D8): who holds a company-wide role's copy in a store.
// Written straight to the development database, as company-store.ts does for the rest of a company's people.

import { sql } from "./map-store";

/** Gives an account (already in the store) the store's copy of a role, as assigning it from the Store panel would. */
export async function giveRoleCopy(email: string, storeName: string, role: string): Promise<void> {
  const db = sql();
  await db`update member set role_id = (select rd.id from role_definitions rd where rd.store_id = member.organization_id and rd.name = ${role})
    where user_id = (select id from "user" where email = ${email}) and organization_id = (select id from organization where name = ${storeName})`;
}

/** The name of the role this account holds in the store. */
export async function roleHeld(email: string, storeName: string): Promise<string> {
  const rows = await sql()`select coalesce(rd.name, m.role) as name from member m join role_definitions rd on rd.id = m.role_id
    where m.user_id = (select id from "user" where email = ${email}) and m.organization_id = (select id from organization where name = ${storeName})`;
  return String(rows[0]?.name);
}
