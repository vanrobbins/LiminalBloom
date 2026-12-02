// Whether anyone who reaches a store can publish planograms (0.7.5 spec §4.1, R0 finding 5): a member whose role holds
// the switch, or the company's Owner (a company store always has one, and holds every store switch). Runs as the table
// owner, not through withStore (the store role cannot read Better Auth's member), filtered by the store id by hand.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

export async function storeHasPublisher(storeId: string): Promise<boolean> {
  const { rows } = await db.execute(sql`
    select (
      exists (
        select 1 from member m
        join role_definitions r on r.store_id = m.organization_id and r.id = m.role_id
        where m.organization_id = ${storeId} and 'planograms.publish' = any(r.switches)
      )
      or exists (
        select 1 from store_profiles sp
        join companies c on c.id = sp.company_id
        where sp.store_id = ${storeId} and c.suspended_at is null
      )
    ) as has`);
  return (rows[0] as { has: boolean } | undefined)?.has === true;
}
