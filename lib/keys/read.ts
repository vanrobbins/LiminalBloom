// What the Store page says about the store's current key (0.7.8 spec 5.3): its version, when it was made and by whom. Never the key.
// Owner `db` (the store role cannot read these tables); only a `store.settings` holder's page asks.

import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { user } from "@/db/auth-schema";
import { db } from "@/db";
import { keyEvents, storeKeys } from "@/db/schema";

export type KeyLine = { version: number; madeAt: Date; by: string | null };

/** The active key's line, or null for a store with no key (older stores from before every store got one). */
export async function activeKeyLine(storeId: string): Promise<KeyLine | null> {
  const [active] = await db.select({ version: storeKeys.version, createdAt: storeKeys.createdAt }).from(storeKeys).where(and(eq(storeKeys.storeId, storeId), eq(storeKeys.status, "active")));
  if (!active) return null;
  const [made] = await db
    .select({ by: user.name })
    .from(keyEvents)
    .leftJoin(user, eq(user.id, keyEvents.actorId))
    .where(and(eq(keyEvents.storeId, storeId), eq(keyEvents.keyVersion, active.version), inArray(keyEvents.event, ["created", "rotated"])))
    .orderBy(asc(keyEvents.createdAt))
    .limit(1);
  return { version: active.version, madeAt: active.createdAt, by: made?.by ?? null };
}

/** "Key version 3 · made Dec 2 by Jo"; version 1 was made with the store. The date is the store's own day. */
export function keyLineText({ version, madeAt, by }: KeyLine, zone: string): string {
  if (version === 1) return "Key version 1 · made when the store was created";
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: zone }).format(madeAt);
  return `Key version ${version} · made ${day}${by ? ` by ${by}` : ""}`;
}
