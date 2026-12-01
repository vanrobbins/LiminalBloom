// Review rounds (0.7.5 spec §3, §4): send a draft for review, send it back, withdraw it, and the reads the screens
// need. A round is one planogram_reviews row; "locked" is an open (`waiting`) row, checked inside each draft write
// (review-sql.ts). Who may do what is the caller's job (the actions); nothing here looks at permissions.

import "server-only";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planogramReviews as reviews, planograms } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";
import { databaseError } from "@/lib/products/errors";

import { closeRound, type Decider } from "./review-sql";
import { NOTE_MAX } from "./review-words";

export { NOTE_MAX };

export type ReviewState = "waiting" | "changes_requested" | "withdrawn" | "published" | "ended";
export type Round = {
  id: string;
  planogramId: string;
  adjustmentId: string | null;
  state: ReviewState;
  draftVersion: number;
  sentBy: string | null;
  sentByName: string;
  sentNote: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedNote: string | null;
  decidedAt: Date | null;
  version: number;
  createdAt: Date;
};

const roundColumns = {
  id: reviews.id,
  planogramId: reviews.planogramId,
  adjustmentId: reviews.adjustmentId,
  state: reviews.state,
  draftVersion: reviews.draftVersion,
  sentBy: reviews.sentBy,
  sentByName: reviews.sentByName,
  sentNote: reviews.sentNote,
  decidedBy: reviews.decidedBy,
  decidedByName: reviews.decidedByName,
  decidedNote: reviews.decidedNote,
  decidedAt: reviews.decidedAt,
  version: reviews.version,
  createdAt: reviews.createdAt,
};

/** A note as stored: trimmed, at most 300 characters, empty = none. */
export const cleanNote = (note: string | null | undefined): string | null => note?.trim().slice(0, NOTE_MAX) || null;

const ofDraft = (storeId: string, planogramId: string, adjustmentId: string | null) =>
  and(eq(reviews.storeId, storeId), eq(reviews.planogramId, planogramId), adjustmentId === null ? isNull(reviews.adjustmentId) : eq(reviews.adjustmentId, adjustmentId));

/** The round waiting on this draft (adjustmentId null = the planogram's own), or null. */
export async function openReview(storeId: string, planogramId: string, adjustmentId: string | null): Promise<Round | null> {
  const [rows] = await withStore(storeId, [db.select(roundColumns).from(reviews).where(and(ofDraft(storeId, planogramId, adjustmentId), eq(reviews.state, "waiting")))] as const);
  return rows[0] ?? null;
}

/** One round by id, in this store. */
export async function reviewById(storeId: string, reviewId: string): Promise<Round | null> {
  const [rows] = await withStore(storeId, [db.select(roundColumns).from(reviews).where(and(eq(reviews.storeId, storeId), eq(reviews.id, reviewId)))] as const);
  return rows[0] ?? null;
}

/** Every round of the draft's layer, newest first. */
export async function reviewHistory(storeId: string, planogramId: string, adjustmentId: string | null): Promise<Round[]> {
  const [rows] = await withStore(storeId, [db.select(roundColumns).from(reviews).where(ofDraft(storeId, planogramId, adjustmentId)).orderBy(desc(reviews.createdAt), desc(reviews.id))] as const);
  return rows;
}

export type SendOutcome = { status: "sent"; id: string } | { status: "draft-changed" } | { status: "already-waiting"; round: Round | null };

/**
 * One insert … select: the round exists only if the draft is still at `expectedVersion` (a planogram: has a draft at
 * that version; an adjustment: still a draft at that version, on this fixture's planogram). The waiting indexes decide
 * two sends at once.
 */
export async function sendForReview(
  storeId: string,
  fixtureId: string,
  adjustmentId: string | null,
  expectedVersion: number,
  sender: { id: string | null; name: string },
  note: string | null,
): Promise<SendOutcome> {
  const sentNote = cleanNote(note);
  const source =
    adjustmentId === null
      ? sql`select p.store_id, p.id, null::uuid, p.version from planograms p
          where p.store_id = ${storeId} and p.fixture_id = ${fixtureId}::uuid and p.has_draft and p.version = ${expectedVersion}`
      : sql`select a.store_id, a.planogram_id, a.id, a.version from planogram_adjustments a
          join planograms p on p.store_id = a.store_id and p.id = a.planogram_id
          where a.store_id = ${storeId} and p.fixture_id = ${fixtureId}::uuid and a.id = ${adjustmentId}::uuid and a.state = 'draft' and a.version = ${expectedVersion}`;
  try {
    const [written] = await withStore(storeId, [
      db.execute(sql`insert into planogram_reviews (store_id, planogram_id, adjustment_id, draft_version, sent_by, sent_by_name, sent_note)
        select s.*, ${sender.id}::text, ${sender.name}::text, ${sentNote}::text from (${source}) s returning id`),
    ] as const);
    const made = (written.rows as { id: string }[])[0];
    return made ? { status: "sent", id: made.id } : { status: "draft-changed" };
  } catch (error) {
    const failure = databaseError(error);
    if (failure?.code !== "23505" || !failure.constraint?.startsWith("planogram_reviews_one_waiting")) throw error;
    const [draft] = await withStore(storeId, [db.select({ id: planograms.id }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.fixtureId, fixtureId)))] as const);
    return { status: "already-waiting", round: draft[0] ? await openReview(storeId, draft[0].id, adjustmentId) : null };
  }
}

export type DecideOutcome = { status: "saved" } | { status: "already-decided"; state: ReviewState; by: string | null } | { status: "not-found" };

/** Closes the round if it is still waiting at `expectedVersion`; otherwise says what happened to it. */
async function decide(storeId: string, reviewId: string, expectedVersion: number, state: "changes_requested" | "withdrawn", decider: Decider, note: string | null): Promise<DecideOutcome> {
  const [current] = await withStore(storeId, [db.select({ planogramId: reviews.planogramId, adjustmentId: reviews.adjustmentId }).from(reviews).where(and(eq(reviews.storeId, storeId), eq(reviews.id, reviewId)))] as const);
  const round = current[0];
  if (!round) return { status: "not-found" };
  const [done] = await withStore(storeId, [
    closeRound(storeId, round.planogramId, round.adjustmentId, state, decider, note, and(eq(reviews.id, reviewId), eq(reviews.version, expectedVersion))).returning({ id: reviews.id }),
  ] as const);
  if (done.length === 1) return { status: "saved" };
  const [now] = await withStore(storeId, [db.select({ state: reviews.state, by: reviews.decidedByName }).from(reviews).where(and(eq(reviews.storeId, storeId), eq(reviews.id, reviewId)))] as const);
  return now[0] ? { status: "already-decided", state: now[0].state, by: now[0].by } : { status: "not-found" };
}

/** The reviewer sends it back; the note is required. */
export async function requestChanges(storeId: string, reviewId: string, expectedVersion: number, decider: Decider, note: string): Promise<DecideOutcome> {
  const cleaned = cleanNote(note);
  if (!cleaned) throw new Error("requestChanges needs a note.");
  return decide(storeId, reviewId, expectedVersion, "changes_requested", decider, cleaned);
}

export function withdrawReview(storeId: string, reviewId: string, expectedVersion: number, decider: Decider): Promise<DecideOutcome> {
  return decide(storeId, reviewId, expectedVersion, "withdrawn", decider, null);
}

export type WaitingReview = {
  id: string;
  fixtureId: string;
  fixtureName: string;
  kind: "planogram" | "adjustment";
  sentByName: string;
  sentNote: string | null;
  createdAt: Date;
};

/** The publishers' queue as a query: what is waiting in the store, oldest first. Exported so Home can batch it with a limit. */
export const waitingQuery = (storeId: string) =>
  db
    .select({
      id: reviews.id,
      fixtureId: planograms.fixtureId,
      fixtureName: planogramNameSql,
      adjustmentId: reviews.adjustmentId,
      sentByName: reviews.sentByName,
      sentNote: reviews.sentNote,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .innerJoin(planograms, and(eq(planograms.storeId, reviews.storeId), eq(planograms.id, reviews.planogramId)))
    .innerJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
    .leftJoin(frameRuns, frameRunJoin)
    .where(and(eq(reviews.storeId, storeId), eq(reviews.state, "waiting")))
    .orderBy(asc(reviews.createdAt));

type WaitingRow = Awaited<ReturnType<typeof waitingQuery>>[number];
export const toWaiting = ({ adjustmentId, ...rest }: WaitingRow): WaitingReview => ({ ...rest, kind: adjustmentId === null ? "planogram" : "adjustment" });

/** What is waiting in the store, oldest first (the publishers' queue). */
export async function waitingReviews(storeId: string): Promise<WaitingReview[]> {
  const [rows] = await withStore(storeId, [waitingQuery(storeId)] as const);
  return rows.map(toWaiting);
}
