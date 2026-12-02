// Publishing and restoring (spec §4.4, §4.6). A publish is one batch: guard,
// insert the version, rewrite this planogram's floor product_locations, drop
// the draft. Search reads product_locations, so it sees the new floor at once.

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { planogramPlacements, planograms, planogramVersions } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { databaseError } from "@/lib/products/errors";
import { guarded } from "@/lib/products/write";

import { endingAdjustments, type EndingAdjustment } from "./adjust";
import { endOpenAdjustments, guardedWith } from "./adjust-core";
import { loadAdjustments } from "./adjust-queries";
import { comparableDraft, diffPlacements, sortByFaceOrder, type FaceChanges } from "./diff";
import { productFits } from "./draft-sources";
import { floorStatements } from "./floor-rows";
import { productLooks } from "./product-looks";
import { loadPlanogram, loadVersion, type PlanogramRow } from "./queries";
import { restoreRows, type Skipped } from "./restore";
import { openReview } from "./review";
import { closeRound, endAdjustmentRounds, endDraftRounds, notInReview } from "./review-sql";
import { draftIssues } from "./rules";
import { buildSnapshot } from "./snapshot";
import type { DraftState, PlanogramScope } from "./types";
import { bumped, isClash, placementInserts, planogramWhere, scopeFor, type InReview, type Statements } from "./write-core";

export type Preview = {
  planogramVersion: number;
  basedOnVersion: number | null;
  nextNumber: number;
  changes: FaceChanges[];
  issues: { id: string; productName: string; message: string }[];
  isEmpty: boolean;
  /** Quick Adjusts this publish ends (spec 0.7.0.9 §6.3): the published one and a draft, with what each changed. */
  adjustments: EndingAdjustment[];
  /** Products that are sold out and still in this draft: it would put them back on the floor. */
  soldOut: string[];
};
export type Publisher = { id: string | null; name: string };
export type PublishOutcome =
  | { status: "saved"; number: number }
  | { status: "draft-changed" }
  | { status: "published-elsewhere"; number: number }
  | { status: "invalid"; message: string }
  | { status: "not-found" };
export type RestoreOutcome = { status: "saved"; skipped: Skipped } | { status: "conflict" } | { status: "not-found" } | InReview;

export async function previewPublish(storeId: string, fixtureId: string): Promise<Preview | null> {
  const scope = await scopeFor(storeId, fixtureId);
  const { row, draft, latest } = await loadPlanogram(storeId, fixtureId);
  if (!scope || !row || !draft) return null;
  const issues = draftIssues(draft.placements, scope.faces);
  const adjustments = endingAdjustments(await loadAdjustments(storeId, row.id), latest?.placements ?? []);
  const looks = await productLooks(storeId, draft.placements.map((p) => p.productId));
  const soldOut = [...new Set(draft.placements.filter((p) => looks[p.productId]?.status === "sold_out").map((p) => p.productName))];
  return {
    planogramVersion: row.version,
    basedOnVersion: row.basedOnVersion,
    nextNumber: (row.publishedVersion ?? 0) + 1,
    // Faces in the planogram's own order (upper table first), not the draft's row/column order.
    changes: sortByFaceOrder(diffPlacements(latest?.placements ?? [], comparableDraft(draft.placements, scope.faces)), scope.faces.map((f) => f.faceId)),
    issues: draft.placements.flatMap((p) => {
      const message = issues.get(p.id);
      return message ? [{ id: p.id, productName: p.productName, message }] : [];
    }),
    isEmpty: draft.placements.length === 0,
    adjustments,
    soldOut,
  };
}

/** Exported so a test can build it from a stale read and prove the guard. */
export function publishStatements(
  storeId: string,
  scope: PlanogramScope,
  row: PlanogramRow,
  draft: DraftState,
  summary: string | null,
  publisher: Publisher,
): Statements {
  const number = (row.publishedVersion ?? 0) + 1;
  return [
    // The same statement ends the planogram's open Quick Adjusts and closes its review rounds, so a refused publish leaves them as they were.
    guardedWith(
      db
        .update(planograms)
        .set({ publishedVersion: number, hasDraft: false, basedOnVersion: null, ...bumped() })
        .where(
          and(
            planogramWhere(storeId, row.id, row.version),
            eq(planograms.hasDraft, true),
            // Belt and braces: every publish also bumps version, so the version guard alone refuses this case.
            sql`${planograms.publishedVersion} is not distinct from ${planograms.basedOnVersion}`,
          ),
        )
        .returning({ id: planograms.id }),
      "planogram",
      [endOpenAdjustments(storeId, row.id), closeRound(storeId, row.id, null, "published", publisher, null, undefined, number), endAdjustmentRounds(storeId, row.id), endDraftRounds(storeId, row.id)],
    ),
    db.insert(planogramVersions).values({
      storeId,
      planogramId: row.id,
      number,
      publishedBy: publisher.id,
      publishedByName: publisher.name,
      summary,
      placements: buildSnapshot(draft.placements, scope.faces),
    }),
    // Only this planogram's faces: other fixtures and stockroom bins are never touched.
    ...floorStatements(storeId, scope.faces.map((f) => f.faceId), draft.placements),
    db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.planogramId, row.id))),
  ];
}

function refusal(current: PlanogramRow, basedOnVersion: number | null): PublishOutcome {
  return current.publishedVersion !== null && current.publishedVersion !== basedOnVersion
    ? { status: "published-elsewhere", number: current.publishedVersion }
    : { status: "draft-changed" };
}

export async function publishDraft(
  storeId: string,
  fixtureId: string,
  expectedVersion: number,
  basedOnVersion: number | null,
  summary: string | null,
  publisher: Publisher,
): Promise<PublishOutcome> {
  const scope = await scopeFor(storeId, fixtureId);
  const { row, draft } = await loadPlanogram(storeId, fixtureId);
  if (!scope || !row) return { status: "not-found" };
  if (!draft || row.version !== expectedVersion) return refusal(row, basedOnVersion);
  if (draftIssues(draft.placements, scope.faces).size > 0) {
    return { status: "invalid", message: "Fix the marked placements before publishing." };
  }
  try {
    await withStore(storeId, publishStatements(storeId, scope, row, draft, summary, publisher));
    return { status: "saved", number: (row.publishedVersion ?? 0) + 1 };
  } catch (error) {
    // A product or face deleted between the load and the batch: the draft changed under us.
    if (databaseError(error)?.code === "23503") return { status: "draft-changed" };
    if (!isClash(error)) throw error;
    const now = (await loadPlanogram(storeId, fixtureId)).row;
    return now ? refusal(now, basedOnVersion) : { status: "not-found" };
  }
}

export async function restoreVersion(storeId: string, fixtureId: string, expectedVersion: number, number: number): Promise<RestoreOutcome> {
  const scope = await scopeFor(storeId, fixtureId);
  const { row } = await loadPlanogram(storeId, fixtureId);
  if (!scope || !row) return { status: "not-found" };
  if (row.version !== expectedVersion) {
    // A send moves the draft's version, so a screen that was open before it is stale and locked: say so, not "changed".
    const waiting = await openReview(storeId, row.id, null);
    return waiting ? { status: "in-review", by: waiting.sentByName, at: waiting.createdAt } : { status: "conflict" };
  }
  const version = await loadVersion(storeId, row.id, number);
  if (!version) return { status: "not-found" };
  const { rows, skipped } = restoreRows(version.placements, scope.faces, await productFits(storeId, version.placements.map((p) => p.productId)));
  try {
    await withStore(storeId, [
      db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.planogramId, row.id))),
      guarded(
        db
          .update(planograms)
          .set({ hasDraft: true, basedOnVersion: sql`${planograms.publishedVersion}`, ...bumped() })
          .where(and(planogramWhere(storeId, row.id, expectedVersion), notInReview(storeId, row.id)))
          .returning({ id: planograms.id }),
        "planogram",
      ),
      ...placementInserts(storeId, row.id, rows),
    ]);
  } catch (error) {
    if (!isClash(error)) throw error;
    const open = await openReview(storeId, row.id, null);
    return open ? { status: "in-review", by: open.sentByName, at: open.createdAt } : { status: "conflict" };
  }
  return { status: "saved", skipped };
}
