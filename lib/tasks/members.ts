// Who is in the store, for the person picker and "Left the store" (0.8.1 spec §4.5). Ids and names only, no emails:
// a task is not access, and everyone in a store sees who is in it. Runs as the table owner (the store role cannot read
// Better Auth's tables), filtered by the store id by hand; the store id comes from the session, never a request.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { member, user } from "@/db/auth-schema";
import { compareNames } from "@/lib/natural-sort";

import type { Person } from "./types";

/** Every person with a `member` row in the store, A to Z. */
export async function storeMembers(storeId: string): Promise<Person[]> {
  const rows = await db.select({ userId: user.id, name: user.name }).from(member).innerJoin(user, eq(user.id, member.userId)).where(eq(member.organizationId, storeId));
  return rows.sort((a, b) => compareNames(a.name, b.name));
}

/** The person's name when they are a member of the store, else null (the assignee check). */
export async function memberName(storeId: string, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, storeId), eq(member.userId, userId)));
  return row?.name ?? null;
}
