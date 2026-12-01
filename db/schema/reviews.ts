// ---------------------------------------------------------------------------
// Review queue (docs/superpowers/specs/2026-12-01-0.7.5-review-queue-design.md §3): one row is
// one round of sending a planogram draft (or a Quick Adjust draft) for review, from send to
// outcome. A waiting row locks its draft. Names are copied in because app_store_user cannot
// read the user table. Grants and RLS are added by hand in 0029, as in 0019.
// ---------------------------------------------------------------------------

import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { user } from "../auth-schema";

import { mapCreatedAt, mapStoreId, mapUpdatedAt, mapVersion } from "./columns";
import { planogramAdjustments } from "./adjustments";
import { planograms } from "./planograms";

export const reviewState = pgEnum("review_state", ["waiting", "changes_requested", "withdrawn", "published", "ended"]);

export const planogramReviews = pgTable(
  "planogram_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: mapStoreId(),
    planogramId: uuid("planogram_id").notNull(),
    // Null = the planogram draft; set = that Quick Adjust draft.
    adjustmentId: uuid("adjustment_id"),
    state: reviewState("state").notNull().default("waiting"),
    // planograms.version (or the adjustment's version) when it was sent.
    draftVersion: integer("draft_version").notNull(),
    sentBy: text("sent_by").references(() => user.id, { onDelete: "set null" }),
    sentByName: text("sent_by_name").notNull(),
    sentNote: text("sent_note"),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedByName: text("decided_by_name"),
    decidedNote: text("decided_note"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // For 'ended': 'new_version' only.
    endedReason: text("ended_reason"),
    // True once the draft this round belonged to is gone (published or discarded): old notes stop showing on a fresh draft.
    draftEnded: boolean("draft_ended").notNull().default(false),
    // The version a publish made, when this round ended in one (planogram rounds only).
    publishedNumber: integer("published_number"),
    version: mapVersion(),
    createdAt: mapCreatedAt(),
    updatedAt: mapUpdatedAt(),
  },
  (t) => [
    index("planogram_reviews_store_state_idx").on(t.storeId, t.state, t.createdAt),
    index("planogram_reviews_store_planogram_idx").on(t.storeId, t.planogramId, t.createdAt.desc()),
    index("planogram_reviews_adjustment_idx").on(t.adjustmentId).where(sql`${t.adjustmentId} is not null`),
    // One open round per draft: the indexes decide a race.
    uniqueIndex("planogram_reviews_one_waiting_planogram").on(t.planogramId).where(sql`${t.state} = 'waiting' and ${t.adjustmentId} is null`),
    uniqueIndex("planogram_reviews_one_waiting_adjustment").on(t.adjustmentId).where(sql`${t.state} = 'waiting'`),
    foreignKey({
      name: "planogram_reviews_planogram_fk",
      columns: [t.storeId, t.planogramId],
      foreignColumns: [planograms.storeId, planograms.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "planogram_reviews_adjustment_fk",
      columns: [t.storeId, t.adjustmentId],
      foreignColumns: [planogramAdjustments.storeId, planogramAdjustments.id],
    }).onDelete("cascade"),
    check("planogram_reviews_decided_at", sql`(${t.decidedAt} is null) = (${t.state} = 'waiting')`),
    check("planogram_reviews_sent_note", sql`char_length(${t.sentNote}) <= 300`),
    check("planogram_reviews_decided_note", sql`char_length(${t.decidedNote}) <= 300`),
    check("planogram_reviews_ended_reason_known", sql`${t.endedReason} is null or ${t.endedReason} = 'new_version'`),
    check("planogram_reviews_ended_reason", sql`(${t.state} = 'ended') = (${t.endedReason} is not null)`),
    check("planogram_reviews_changes_note", sql`${t.state} <> 'changes_requested' or ${t.decidedNote} is not null`),
  ],
);
