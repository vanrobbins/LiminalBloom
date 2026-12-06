// The retrying sweep (0.8.10 spec §4.5): deleted stores whose images or rooms are not clean yet, oldest first, up to 10 tries each.
// Runs after every delete (limit 5) and from `npm run stores:sweep` (scripts/stores-sweep.ts).

import "server-only";

import { and, asc, gte, isNull, lt, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { storeDeletions } from "@/db/schema";

import { cleanStoreLeftovers } from "./leftovers";

export const MAX_CLEANUP_TRIES = 10;

/**
 * `except` is a record that just failed (the caller already counted that try). `stuck` also takes the rows at the cap: their tries start
 * again from 0, so a person running `npm run stores:sweep -- --stuck` gets a full set of tries once the cause is fixed.
 */
export async function sweepStoreLeftovers({ limit, except, stuck }: { limit: number; except?: string; stuck?: boolean }): Promise<{ tried: number; clean: number }> {
  if (stuck) await db.update(storeDeletions).set({ cleanupTries: 0 }).where(and(isNull(storeDeletions.cleanupDoneAt), gte(storeDeletions.cleanupTries, MAX_CLEANUP_TRIES)));
  const rows = await db
    .select({ id: storeDeletions.id })
    .from(storeDeletions)
    .where(and(isNull(storeDeletions.cleanupDoneAt), lt(storeDeletions.cleanupTries, MAX_CLEANUP_TRIES), ...(except ? [ne(storeDeletions.id, except)] : [])))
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
