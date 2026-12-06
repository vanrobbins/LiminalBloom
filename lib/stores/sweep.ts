// The retrying sweep (0.8.10 spec §4.5): deleted stores whose images or rooms are not clean yet, oldest first, up to 10 tries each.
// Runs after every delete (limit 5) and from `npm run stores:sweep` (scripts/stores-sweep.ts).

import "server-only";

import { and, asc, isNull, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { storeDeletions } from "@/db/schema";

import { cleanStoreLeftovers } from "./leftovers";

export const MAX_CLEANUP_TRIES = 10;

export async function sweepStoreLeftovers({ limit }: { limit: number }): Promise<{ tried: number; clean: number }> {
  const rows = await db
    .select({ id: storeDeletions.id })
    .from(storeDeletions)
    .where(and(isNull(storeDeletions.cleanupDoneAt), lt(storeDeletions.cleanupTries, MAX_CLEANUP_TRIES)))
    .orderBy(asc(storeDeletions.createdAt))
    .limit(limit);
  let clean = 0;
  for (const { id } of rows) if (await cleanStoreLeftovers(id)) clean += 1;
  return { tried: rows.length, clean };
}

/** Deleted stores that gave up after the last try; the admin stores page says how many. */
export async function stuckStoreLeftovers(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(storeDeletions)
    .where(and(isNull(storeDeletions.cleanupDoneAt), sql`${storeDeletions.cleanupTries} >= ${MAX_CLEANUP_TRIES}`));
  return row?.n ?? 0;
}
