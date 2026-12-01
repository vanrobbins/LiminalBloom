// Review rounds (0.7.5 spec §3, §4): send a draft for review, send it back, withdraw it, and the reads the screens
// need. A round is one planogram_reviews row; "locked" is an open (`waiting`) row, checked inside each draft write
// (review-sql.ts). Who may do what is the caller's job (the actions); nothing here looks at permissions.

import "server-only";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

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
  /** The draft this round belonged to is gone (published or discarded). */
  draftEnded: boolean;
  /** The version a publish made when it closed this round (planogram rounds only). */
  publishedNumber: number | null;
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
  draftEnded: reviews.draftEnded,
  publishedNumber: reviews.publishedNumber,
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

/** `version` is the draft's version after the send (the send bumps it), `at` the round's creation time: what the sender's screen carries on. */
export type SendOutcome = { status: "sent"; id: string; version: number; at: Date } | { status: "draft-changed" } | { status: "already-waiting"; round: Round | null };

/**
 * One statement: the draft's version moves up and the round is inserted only if that guarded update hit a row (a planogram: has a draft
 * at `expectedVersion`; an adjustment: still a draft at that version, on this fixture's planogram). Moving the version serialises the send
 * with every guarded save and publish through the row lock, so a write racing the send loses cleanly. The waiting indexes decide two sends at once.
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
  const bump =
    adjustmentId === null
      ? sql`update planograms set version = version + 1, updated_at = now()
          where store_id = ${storeId} and fixture_id = ${fixtureId}::uuid and has_draft and version = ${expectedVersion}
          returning store_id, id as planogram_id, null::uuid as adjustment_id, version`
      : sql`update planogram_adjustments set version = version + 1, updated_at = now()
          where store_id = ${storeId} and id = ${adjustmentId}::uuid and state = 'draft' and version = ${expectedVersion}
            and planogram_id in (select id from planograms where store_id = ${storeId} and fixture_id = ${fixtureId}::uuid)
          returning store_id, planogram_id, id as adjustment_id, version`;
  try {
    const [written] = await withStore(storeId, [
      db.execute(sql`with bumped as (${bump})
        insert into planogram_reviews (store_id, planogram_id, adjustment_id, draft_version, sent_by, sent_by_name, sent_note)
        select b.store_id, b.planogram_id, b.adjustment_id, b.version, ${sender.id}::text, ${sender.name}::text, ${sentNote}::text from bumped b
        returning id, draft_version, created_at`),
    ] as const);
    const made = (written.rows as { id: string; draft_version: number; created_at: string | Date }[])[0];
    if (made) return { status: "sent", id: made.id, version: made.draft_version, at: new Date(made.created_at) };
    // Not sent: the draft moved, or another send got there first and moved it (that one is what the sender should hear about).
    const waiting = await waitingOn(storeId, fixtureId, adjustmentId);
    return waiting ? { status: "already-waiting", round: waiting } : { status: "draft-changed" };
  } catch (error) {
    const failure = databaseError(error);
    if (failure?.code !== "23505" || !failure.constraint?.startsWith("planogram_reviews_one_waiting")) throw error;
    return { status: "already-waiting", round: await waitingOn(storeId, fixtureId, adjustmentId) };
  }
}

/** The round waiting on this fixture's draft (planogram or Quick Adjust), or null. */
async function waitingOn(storeId: string, fixtureId: string, adjustmentId: string | null): Promise<Round | null> {
  const [draft] = await withStore(storeId, [db.select({ id: planograms.id }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.fixtureId, fixtureId)))] as const);
  return draft[0] ? openReview(storeId, draft[0].id, adjustmentId) : null;
}

export type DecideOutcome = { status: "saved" } | { status: "already-decided"; state: ReviewState; by: string | null } | { status: "not-found" };

/**
 * Closes the round if it is still waiting at `expectedVersion`; otherwise says what happened to it. When it closes, the same statement moves the draft's
 * version, so a publish or save that read the draft before this decision is refused rather than landing on a draft that was just sent back or pulled.
 */
async function decide(storeId: string, reviewId: string, expectedVersion: number, state: "changes_requested" | "withdrawn", decider: Decider, note: string | null): Promise<DecideOutcome> {
  const [current] = await withStore(storeId, [db.select({ planogramId: reviews.planogramId, adjustmentId: reviews.adjustmentId }).from(reviews).where(and(eq(reviews.storeId, storeId), eq(reviews.id, reviewId)))] as const);
  const round = current[0];
  if (!round) return { status: "not-found" };
  const closed = closeRound(storeId, round.planogramId, round.adjustmentId, state, decider, note, and(eq(reviews.id, reviewId), eq(reviews.version, expectedVersion), sql`exists (select 1 from locked)`)).returning({
    id: reviews.id,
    planogramId: reviews.planogramId,
    adjustmentId: reviews.adjustmentId,
  });
  const [done] = await withStore(storeId, [
    // The draft's row is locked first (a publish takes planograms, then the round), so the two never wait on each other; `closed` reads `locked`.
    db.execute(sql`with locked as (select id from ${round.adjustmentId === null ? sql`planograms` : sql`planogram_adjustments`}
        where store_id = ${storeId} and id = ${round.adjustmentId ?? round.planogramId} for update),
      closed as ${closed},
      bump as (update planograms set version = version + 1, updated_at = now()
        where store_id = ${storeId} and id in (select "planogram_id" from closed where "adjustment_id" is null) and has_draft returning id),
      bump_adjustment as (update planogram_adjustments set version = version + 1, updated_at = now()
        where store_id = ${storeId} and id in (select "adjustment_id" from closed where "adjustment_id" is not null) and state = 'draft' returning id)
      select id from closed`),
  ] as const satisfies readonly BatchItem<"pg">[]);
  if (done.rows.length === 1) return { status: "saved" };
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
