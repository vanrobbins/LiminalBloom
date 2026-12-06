// Who may end or upgrade a standalone store: the member whose role is the store's top role, the built-in Store Manager (0.8.10 spec §4.1,
// DECISIONS "v0.8.10"). Not a switch: `store.settings` can be handed to any role, and a company role is synthetic. Read from the member row.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { member } from "@/db/auth-schema";
import { roleDefinitions } from "@/db/schema";

export async function holdsTopRole(storeId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(roleDefinitions, and(eq(roleDefinitions.storeId, member.organizationId), eq(roleDefinitions.id, member.roleId)))
    .where(and(eq(member.organizationId, storeId), eq(member.userId, userId), eq(roleDefinitions.builtin, "store_manager")));
  return rows.length > 0;
}
