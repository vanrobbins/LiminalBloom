// How many stores one person may have created (0.8.4c A6): each store gets a key, roles and a catalog, so
// creation is capped. A creator is recorded as the member whose Better Auth role is "owner" (the creation hook
// adds them that way); a store someone was only invited into never counts.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

export const MAX_STORES_CREATED = 10;

export async function storesCreatedBy(userId: string): Promise<number> {
  const result = await db.execute(sql`
    select count(*)::int as n from member
    where user_id = ${userId}::text and 'owner' = any (string_to_array(replace(role, ' ', ''), ','))`);
  return (result.rows[0] as { n: number }).n;
}
