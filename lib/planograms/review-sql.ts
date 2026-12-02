// The review-round pieces a draft write or a publish carries inside its own statements (0.7.5 spec §4.2, §4.3, §4.5):
// the open-round guard, and the updates that close a round. Nothing here reads first: the check is part of the write.

import "server-only";

import { and, eq, isNull, ne, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustments, planogramReviews as reviews } from "@/db/schema";

/** No round is waiting on this planogram's own draft: put in the write's `where`, so a write racing a send loses cleanly. */
export const notInReview = (storeId: string, planogramId: string) =>
  sql`not exists (select 1 from planogram_reviews r where r.store_id = ${storeId} and r.planogram_id = ${planogramId}::uuid and r.adjustment_id is null and r.state = 'waiting')`;

/** The same for one Quick Adjust draft (a planogram round doesn't lock it, nor the reverse). */
export const adjustmentNotInReview = (storeId: string, adjustmentId: string) =>
  sql`not exists (select 1 from planogram_reviews r where r.store_id = ${storeId} and r.adjustment_id = ${adjustmentId}::uuid and r.state = 'waiting')`;

export type Decider = { id: string | null; name: string };

/**
 * Closes the draft's open round (adjustmentId null = the planogram's own); touches no rows when nothing is waiting. `only` narrows it
 * (the reviewer's version guard). A publish also ends the draft the round belonged to (`draftEnded`) and records the version it made.
 */
export const closeRound = (
  storeId: string,
  planogramId: string,
  adjustmentId: string | null,
  state: "published" | "changes_requested" | "withdrawn",
  decider: Decider,
  note: string | null = null,
  only?: SQL,
  publishedNumber: number | null = null,
) =>
  db
    .update(reviews)
    .set({
      state,
      decidedAt: new Date(),
      decidedBy: decider.id,
      decidedByName: decider.name,
      decidedNote: note,
      ...(state === "published" ? { draftEnded: true, publishedNumber } : {}),
      version: sql`${reviews.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(reviews.storeId, storeId),
        eq(reviews.planogramId, planogramId),
        adjustmentId === null ? isNull(reviews.adjustmentId) : eq(reviews.adjustmentId, adjustmentId),
        eq(reviews.state, "waiting"),
        only,
      ),
    );

/** A full publish ends the waiting rounds of the planogram's draft adjustments (as endOpenAdjustments ends the drafts). */
export const endAdjustmentRounds = (storeId: string, planogramId: string) =>
  db
    .update(reviews)
    .set({ state: "ended", endedReason: "new_version", draftEnded: true, decidedAt: new Date(), version: sql`${reviews.version} + 1`, updatedAt: new Date() })
    .where(
      and(
        eq(reviews.storeId, storeId),
        eq(reviews.planogramId, planogramId),
        eq(reviews.state, "waiting"),
        sql`${reviews.adjustmentId} in (select a.id from ${planogramAdjustments} a where a.store_id = ${storeId} and a.planogram_id = ${planogramId}::uuid and a.state = 'draft')`,
      ),
    );

/**
 * The rounds already closed on a draft that is now gone (published or discarded): their notes stop showing. The waiting round, if any,
 * is closed by its own statement (in the same snapshot it still reads as waiting, so the two never touch one row).
 * `adjustmentId` undefined = every layer of the planogram; null = the planogram's own draft; an id = that Quick Adjust.
 */
export const endDraftRounds = (storeId: string, planogramId: string, adjustmentId?: string | null) =>
  db
    .update(reviews)
    .set({ draftEnded: true })
    .where(
      and(
        eq(reviews.storeId, storeId),
        eq(reviews.planogramId, planogramId),
        adjustmentId === undefined ? undefined : adjustmentId === null ? isNull(reviews.adjustmentId) : eq(reviews.adjustmentId, adjustmentId),
        ne(reviews.state, "waiting"),
        eq(reviews.draftEnded, false),
      ),
    );
