// The publishers' queue (0.7.5 spec §3): what is waiting for review in a store. Split from review.ts, which re-exports it.

import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planogramReviews as reviews, planograms } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";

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
