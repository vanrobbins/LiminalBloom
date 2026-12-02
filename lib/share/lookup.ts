// The public page's side of a link (spec 0.7.6 §4.3 steps 2 and 5). The visitor has no session and no store, so this
// reads as the table owner, like lookInvitation; nothing here is scoped by the store role. Every failure is the
// same null: the page never says why a link is not usable.

import "server-only";

import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { planogramShareLinks as links } from "@/db/schema";
import { storePaused } from "@/lib/access/store-paused";

import { hashToken, isTokenShape } from "./token";

export type LookedLink = { linkId: string; storeId: string; planogramId: string; createdByName: string; expiresAt: Date };

/** The live link this secret opens: not turned off, not ended, its store and company not paused. */
export async function lookShareLink(token: string, now: Date = new Date()): Promise<LookedLink | null> {
  if (!isTokenShape(token)) return null;
  const [row] = await db
    .select({ linkId: links.id, storeId: links.storeId, planogramId: links.planogramId, createdByName: links.createdByName, expiresAt: links.expiresAt })
    .from(links)
    .where(and(eq(links.tokenHash, hashToken(token)), isNull(links.turnedOffAt), gt(links.expiresAt, now), sql`not ${storePaused(links.storeId)}`));
  return row ?? null;
}

/** Counts an open, at most once per link per 5 minutes however many hits come (the write is the throttle). */
export async function touchShareLink(linkId: string): Promise<boolean> {
  const rows = await db
    .update(links)
    .set({ openCount: sql`${links.openCount} + 1`, lastOpenedAt: sql`now()` })
    .where(and(eq(links.id, linkId), or(isNull(links.lastOpenedAt), lt(links.lastOpenedAt, sql`now() - interval '5 minutes'`))))
    .returning({ id: links.id });
  return rows.length > 0;
}
