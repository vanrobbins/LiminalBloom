// Home's own reads (spec 0.7.0.6 section 5.2): one store-scoped batch, so one Neon
// request with row-level security on. The explicit store filters keep each query
// right on its own; the composite (store_id, ...) joins keep a version, its
// planogram and its fixture in the same store.

import "server-only";

import { and, asc, desc, eq, gte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planogramReviews as reviews, planograms, planogramVersions, products, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";
import { toWaiting, waitingQuery, type WaitingReview } from "@/lib/planograms/review";
import { placeCondition } from "@/lib/products/queries";
import { styleKey } from "@/lib/products/style-search";

import type { OnSale, ProductLine, PublishRow } from "./types";
import { draftsCutoff, type OwnRound } from "./your-drafts";

export const RECENT_PUBLISHES = 5;
export const REVIEW_SHOWN = 5;
export const PRODUCTS_SHOWN = 5;

/** What the caller asks for beyond the always-read counts; each is null in the result unless asked, so a viewer who may not see it never has it read. `ownRoundsOf` is the viewer's user id. */
export type HomeWants = { soldOut: boolean; unplaced?: boolean; soldOutList?: boolean; onSale?: boolean; review?: boolean; ownRoundsOf?: string | null; now?: Date };

/** `soldOutCount` is null unless the caller asked (readsFor.soldOut): a viewer who may not see it never has it read. */
export type HomeReads = {
  recentPublishes: PublishRow[];
  productCount: number;
  /** Null unless asked (Not placed yet's product part): a viewer who may not see it never has it read. */
  unplacedCount: number | null;
  soldOutCount: number | null;
  /** All carried sold-out products and the latest few (0.8.5, products.stock); null unless asked. */
  soldOutList: { count: number; rows: ProductLine[] } | null;
  onSale: OnSale | null;
  waiting: { rows: WaitingReview[]; total: number } | null;
  ownRounds: OwnRound[] | null;
};

const count = sql<number>`count(*)::int`;
/** One per style, as the Products list counts (a style's colorways are one row there; search-rows.ts byStyle). */
const styles = sql<number>`count(distinct ${styleKey})::int`;

/** The latest few carried products with this status, most recently changed first, through the same carried join the Products filter uses. */
function statusRows(storeId: string, status: "sold_out" | "on_sale") {
  return db
    .select({ id: products.id, name: products.name, color: products.color })
    .from(products)
    .innerJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId)))
    .where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.status, status)))
    .orderBy(desc(storeProducts.updatedAt), asc(products.name), asc(products.id))
    .limit(PRODUCTS_SHOWN);
}

function statusCount(storeId: string, status: "sold_out" | "on_sale") {
  return db
    .select({ n: styles })
    .from(products)
    .innerJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId)))
    .where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.status, status)));
}

export async function homeReads(storeId: string, wants: HomeWants = { soldOut: false }): Promise<HomeReads> {
  // Only the products this store carries.
  const carried = and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId));
  // The viewer's own rounds that may still be news; `resent` = a newer round exists for the same draft (anyone's; only its existence is read).
  const own = wants.ownRoundsOf
    ? ([
        db
          .select({
            id: reviews.id,
            fixtureId: planograms.fixtureId,
            fixtureName: planogramNameSql,
            adjustmentId: reviews.adjustmentId,
            state: reviews.state,
            decidedByName: reviews.decidedByName,
            decidedAt: reviews.decidedAt,
            createdAt: reviews.createdAt,
            draftEnded: reviews.draftEnded,
            resent: sql<boolean>`exists (select 1 from planogram_reviews n where n.store_id = ${reviews.storeId} and n.planogram_id = ${reviews.planogramId} and n.adjustment_id is not distinct from ${reviews.adjustmentId} and n.created_at > ${reviews.createdAt})`,
          })
          .from(reviews)
          .innerJoin(planograms, and(eq(planograms.storeId, reviews.storeId), eq(planograms.id, reviews.planogramId)))
          .innerJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
          .leftJoin(frameRuns, frameRunJoin)
          .where(and(eq(reviews.storeId, storeId), eq(reviews.sentBy, wants.ownRoundsOf), or(eq(reviews.state, "waiting"), and(eq(reviews.state, "changes_requested"), eq(reviews.draftEnded, false), gte(reviews.decidedAt, draftsCutoff(wants.now ?? new Date()))))))
          .orderBy(desc(reviews.createdAt)),
      ] as const)
    : ([] as const);
  const [publishes, all, ...optional] = await withStore(storeId, [
    db
      .select({
        fixtureId: fixtures.id,
        fixtureName: planogramNameSql,
        version: planogramVersions.number,
        publisherName: planogramVersions.publishedByName,
        publishedAt: planogramVersions.publishedAt,
      })
      .from(planogramVersions)
      .innerJoin(planograms, and(eq(planograms.storeId, planogramVersions.storeId), eq(planograms.id, planogramVersions.planogramId)))
      .innerJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
      .leftJoin(frameRuns, frameRunJoin)
      .where(eq(planogramVersions.storeId, storeId))
      .orderBy(desc(planogramVersions.publishedAt), desc(planogramVersions.number))
      .limit(RECENT_PUBLISHES),
    db.select({ n: styles }).from(products).innerJoin(storeProducts, carried),
    ...(wants.unplaced ? [db.select({ n: styles }).from(products).innerJoin(storeProducts, carried).where(placeCondition("unplaced"))] : ([] as const)),
    // Sold out and still on a display (a floor location; a bin is not one), through the Products filter's own SQL.
    ...(wants.soldOut ? [db.select({ n: styles }).from(products).innerJoin(storeProducts, carried).where(and(eq(storeProducts.status, "sold_out"), placeCondition("floor")))] : ([] as const)),
    ...(wants.soldOutList ? [statusCount(storeId, "sold_out"), statusRows(storeId, "sold_out")] : ([] as const)),
    ...(wants.onSale ? [statusCount(storeId, "on_sale"), statusRows(storeId, "on_sale")] : ([] as const)),
    ...(wants.review ? [waitingQuery(storeId).limit(REVIEW_SHOWN), db.select({ n: count }).from(reviews).where(and(eq(reviews.storeId, storeId), eq(reviews.state, "waiting")))] : ([] as const)),
    ...own,
  ] as const);
  // The optional reads come back in the order they were asked, so each is taken in turn.
  let next = 0;
  const take = <T>(asked: boolean): T | null => (asked ? (optional[next++] as T) : null);
  const unplaced = take<{ n: number }[]>(!!wants.unplaced);
  const soldOut = take<{ n: number }[]>(wants.soldOut);
  const soldList = take<{ n: number }[]>(!!wants.soldOutList);
  const soldRows = take<ProductLine[]>(!!wants.soldOutList);
  const saleCount = take<{ n: number }[]>(!!wants.onSale);
  const saleRows = take<ProductLine[]>(!!wants.onSale);
  const queue = take<Awaited<ReturnType<typeof waitingQuery>>>(!!wants.review);
  const queued = take<{ n: number }[]>(!!wants.review);
  const mine = take<(Omit<OwnRound, "kind"> & { adjustmentId: string | null })[]>(!!wants.ownRoundsOf);
  return {
    recentPublishes: publishes,
    productCount: all[0]?.n ?? 0,
    unplacedCount: unplaced ? (unplaced[0]?.n ?? 0) : null,
    soldOutCount: soldOut ? (soldOut[0]?.n ?? 0) : null,
    soldOutList: soldList && soldRows ? { count: soldList[0]?.n ?? 0, rows: soldRows } : null,
    onSale: saleCount && saleRows ? { count: saleCount[0]?.n ?? 0, rows: saleRows } : null,
    waiting: queue && queued ? { rows: queue.map(toWaiting), total: queued[0]?.n ?? 0 } : null,
    ownRounds: mine ? mine.map(({ adjustmentId, ...r }): OwnRound => ({ ...r, kind: adjustmentId === null ? "planogram" : "adjustment" })) : null,
  };
}
