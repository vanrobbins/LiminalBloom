// Database helper for company-wide-roles.spec.ts (0.7.1d, D8): the role an account holds in a store.

import { sql } from "./map-store";

/** The name of the role this account holds in the store. */
export async function roleHeld(email: string, storeName: string): Promise<string> {
  const rows = await sql()`select coalesce(rd.name, m.role) as name from member m join role_definitions rd on rd.id = m.role_id
    where m.user_id = (select id from "user" where email = ${email}) and m.organization_id = (select id from organization where name = ${storeName})`;
  return String(rows[0]?.name);
}
