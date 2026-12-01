// The review-round pieces a draft write or a publish carries inside its own statements (0.7.5 spec §4.2, §4.3, §4.5):
// the open-round guard, and the updates that close a round. Nothing here reads first: the check is part of the write.

import "server-only";

import { and, eq, isNull, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { planogramAdjustments, planogramReviews as reviews } from "@/db/schema";

/** No round is waiting on this planogram's own draft: put in the write's `where`, so a write racing a send loses cleanly. */
export const notInReview = (storeId: string, planogramId: string) =>
  sql`not exists (select 1 from planogram_reviews r where r.store_id = ${storeId} and r.planogram_id = ${planogramId}::uuid and r.adjustment_id is null and r.state = 'waiting')`;

/** The same for one Quick Adjust draft (a planogram round doesn't lock it, nor the reverse). */
export const adjustmentNotInReview = (storeId: string, adjustmentId: string) =>
  sql`not exists (select 1 from planogram_reviews r where r.store_id = ${storeId} and r.adjustment_id = ${adjustmentId}::uuid and r.state = 'waiting')`;

export type Decider = { id: string | null; name: string };

/** Closes the draft's open round (adjustmentId null = the planogram's own); touches no rows when nothing is waiting. `only` narrows it (the reviewer's version guard). */
export const closeRound = (
  storeId: string,
  planogramId: string,
  adjustmentId: string | null,
  state: "published" | "changes_requested" | "withdrawn",
  decider: Decider,
  note: string | null = null,
  only?: SQL,
) =>
  db
    .update(reviews)
    .set({ state, decidedAt: new Date(), decidedBy: decider.id, decidedByName: decider.name, decidedNote: note, version: sql`${reviews.version} + 1`, updatedAt: new Date() })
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
    .set({ state: "ended", endedReason: "new_version", decidedAt: new Date(), version: sql`${reviews.version} + 1`, updatedAt: new Date() })
    .where(
      and(
        eq(reviews.storeId, storeId),
        eq(reviews.planogramId, planogramId),
        eq(reviews.state, "waiting"),
        sql`${reviews.adjustmentId} in (select a.id from ${planogramAdjustments} a where a.store_id = ${storeId} and a.planogram_id = ${planogramId}::uuid and a.state = 'draft')`,
      ),
    );
