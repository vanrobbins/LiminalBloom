// Whether a fixture is in this store, for the token route: a planogram room for a fixture that
// does not exist (or is another store's) gets no token.

import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, planogramReviews, planograms } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

export async function fixtureInStore(storeId: string, fixtureId: string): Promise<boolean> {
  const [rows] = await withStore(storeId, [
    db.select({ id: fixtures.id }).from(fixtures).where(and(eq(fixtures.storeId, storeId), eq(fixtures.id, fixtureId))),
  ] as const);
  return rows.length > 0;
}

/** A round is waiting on this fixture's own planogram draft (a Quick Adjust round doesn't lock the planogram room). */
export async function fixtureInReview(storeId: string, fixtureId: string): Promise<boolean> {
  const [rows] = await withStore(storeId, [
    db
      .select({ id: planogramReviews.id })
      .from(planogramReviews)
      .innerJoin(planograms, and(eq(planograms.storeId, planogramReviews.storeId), eq(planograms.id, planogramReviews.planogramId)))
      .where(and(eq(planogramReviews.storeId, storeId), eq(planograms.fixtureId, fixtureId), isNull(planogramReviews.adjustmentId), eq(planogramReviews.state, "waiting")))
      .limit(1),
  ] as const);
  return rows.length > 0;
}
