// The Hub spec's own store (test-account.ts: HUB_STORE). Setup creates it with its manager account, adds the Sales Associate
// account, and seeds the Hub stock once. Rows are written straight to the development database, like role-store.ts.

import { randomUUID } from "node:crypto";

import { sql } from "./map-store";
import { hubAccount, HUB_STORE } from "./test-account";

/** The Hub store's id, found through the manager account that made it; null before setup has made it. */
export async function hubStoreId(): Promise<string | null> {
  const [row] = await sql()`
    select o.id from organization o
    join member m on m.organization_id = o.id
    join "user" u on u.id = m.user_id
    where u.email = ${hubAccount("store_manager").email} and o.name = ${HUB_STORE}
    limit 1`;
  return row ? String(row.id) : null;
}

/** Puts the Sales Associate account in the Hub store with that role. Safe to repeat. */
export async function placeHubAssociate(store: string): Promise<void> {
  const db = sql();
  const [role] = await db`select id from role_definitions where store_id = ${store} and builtin = 'sales_associate'`;
  const [account] = await db`select id from "user" where email = ${hubAccount("sales_associate").email}`;
  const [already] = await db`select id from member where organization_id = ${store} and user_id = ${account.id}`;
  if (already) await db`update member set role_id = ${role.id} where id = ${already.id}`;
  else await db`insert into member (id, organization_id, user_id, role, created_at, role_id) values (${randomUUID()}, ${store}, ${account.id}, 'member', now(), ${role.id})`;
}
