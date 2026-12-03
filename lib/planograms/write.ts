// Draft writes (spec §4.2–4.5, §4.7). Each loads, checks in code with the
// editor's own rules, then writes one store-scoped batch guarded by
// layout_assert: the planogram's version (nothing saved between this check and
// this write) and, for an edit, the placement's version (the two-device rule).
// Any guard raising rolls the whole batch back (write-core.ts).

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import { planogramPlacements, planograms } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";
import { guarded } from "@/lib/products/write";

import { guardedWith } from "./adjust-core";
import { floorLocations, productFits } from "./draft-sources";
import { layersAfter, type Layers } from "./layer-depths";
import { loadPlanogram, type PlanogramRow } from "./queries";
import { restoreRows } from "./restore";
import { openReview } from "./review";
import { endDraftRounds, notInReview } from "./review-sql";
import { checkPlacement } from "./rules";
import type { Change, PlacementFields, PlanogramScope } from "./types";
import {
  attempt,
  bumped,
  CONFLICT,
  NOT_FOUND,
  placementInserts,
  planogramWhere,
  retryingPlanogramClash,
  SAVED,
  scopeFor,
  type Outcome,
  type Statements,
} from "./write-core";

/**
 * Moving folded product onto a frame rack hangs it instead (frame racks spec §3):
 * side-hung, the product's own side-hung width, one row on the rail. Anything else is
 * returned as it came.
 */
export function onRail(change: Change, scope: PlanogramScope, sideHungColumns: number): Change {
  if (change.kind !== "update" || change.fields.presentation !== "folded") return change;
  const face = scope.faces.find((f) => f.faceId === change.fields.faceId);
  if (face?.fixtureType !== "frame_rack") return change;
  return { ...change, fields: { ...change.fields, presentation: "side_hung", colSpan: sideHungColumns, row: 0, rowSpan: 1 } };
}

const placementWhere = (storeId: string, row: PlanogramRow, id: string, version: number) =>
  and(
    eq(planogramPlacements.storeId, storeId),
    eq(planogramPlacements.planogramId, row.id),
    eq(planogramPlacements.id, id),
    eq(planogramPlacements.version, version),
  );

export function startDraft(storeId: string, fixtureId: string, expectedVersion: number | null): Promise<Outcome> {
  return attempt(async () => {
    const scope = await scopeFor(storeId, fixtureId);
    if (!scope) return NOT_FOUND;
    const { row, latest } = await loadPlanogram(storeId, fixtureId);
    if ((row?.version ?? null) !== expectedVersion || row?.hasDraft) return CONFLICT;
    const rows = latest
      ? restoreRows(latest.placements, scope.faces, await productFits(storeId, latest.placements.map((p) => p.productId)), true).rows
      : await floorLocations(storeId, scope.faces.map((f) => f.faceId));
    const id = row?.id ?? randomUUID();
    // No row yet: two first starts both insert and the unique fixture index refuses one.
    const head: BatchItem<"pg"> = row
      ? guarded(
          db
            .update(planograms)
            .set({ hasDraft: true, basedOnVersion: row.publishedVersion, ...bumped() })
            .where(and(planogramWhere(storeId, row.id, row.version), eq(planograms.hasDraft, false)))
            .returning({ id: planograms.id }),
          "planogram",
        )
      : db.insert(planograms).values({ id, storeId, fixtureId, hasDraft: true });
    await withStore(storeId, [head, ...placementInserts(storeId, id, rows)]);
    return SAVED;
  });
}

/** Only the placement's own fields: never let them set the server's ids. */
const fieldValues = (f: PlacementFields): PlacementFields => ({
  faceId: f.faceId,
  presentation: f.presentation,
  col: f.col,
  row: f.row,
  colSpan: f.colSpan,
  rowSpan: f.rowSpan,
  pieceCount: f.pieceCount,
});

const NO_LAYERS: Layers = { depth: 0, others: [] };

/**
 * Exported so a test can build it from a stale read and prove the guard (as lib/layout/save.test.ts does).
 * `layers` renumbers the rows sharing rail space with it (layers.ts); the planogram's version guard
 * covers them, so their own versions don't move. `newId` is what an add is written under (the caller tells the screen).
 */
export function changeStatements(storeId: string, row: PlanogramRow, change: Change, productId: string, layers: Layers = NO_LAYERS, newId: string = randomUUID()): Statements {
  const head = guarded(
    db
      .update(planograms)
      .set(bumped())
      .where(and(planogramWhere(storeId, row.id, row.version), eq(planograms.hasDraft, true), notInReview(storeId, row.id)))
      .returning({ id: planograms.id }),
    "planogram",
  );
  const renumbered = layers.others.map(([id, depth]) =>
    db
      .update(planogramPlacements)
      .set({ depth })
      .where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.planogramId, row.id), eq(planogramPlacements.id, id))),
  );
  if (change.kind === "add") {
    return [head, db.insert(planogramPlacements).values({ ...fieldValues(change.fields), depth: layers.depth, id: newId, storeId, planogramId: row.id, productId }), ...renumbered];
  }
  const where = placementWhere(storeId, row, change.id, change.version);
  const write =
    change.kind === "remove"
      ? db.delete(planogramPlacements).where(where).returning({ id: planogramPlacements.id })
      : db
          .update(planogramPlacements)
          .set({ ...fieldValues(change.fields), depth: layers.depth, version: sql`${planogramPlacements.version} + 1`, updatedAt: new Date() })
          .where(where)
          .returning({ id: planogramPlacements.id });
  return [head, guarded(write, "placement"), ...renumbered];
}

export async function saveChange(storeId: string, fixtureId: string, change: Change): Promise<Outcome> {
  // A planogram clash that is the review guard answers "in review" at once; only a true version clash goes round the retry again.
  const once = async (): Promise<Outcome> => {
    try {
      return await saveChangeOnce(storeId, fixtureId, change);
    } catch (error) {
      if (conflictLabel(error) === "planogram") {
        const waiting = await inReviewAfterClash(storeId, fixtureId, CONFLICT);
        if (waiting.status === "in-review") return waiting;
      }
      throw error;
    }
  };
  return inReviewAfterClash(storeId, fixtureId, await attempt(() => retryingPlanogramClash(once)));
}

/** A clash is "in review" when a round is waiting on the draft; read only now, for the reply (the guard is in the write's SQL). */
async function inReviewAfterClash(storeId: string, fixtureId: string, outcome: Outcome): Promise<Outcome> {
  if (outcome.status !== "conflict") return outcome;
  const [rows] = await withStore(storeId, [db.select({ id: planograms.id }).from(planograms).where(and(eq(planograms.storeId, storeId), eq(planograms.fixtureId, fixtureId)))] as const);
  const open = rows[0] ? await openReview(storeId, rows[0].id, null) : null;
  return open ? { status: "in-review", by: open.sentByName, at: open.createdAt } : outcome;
}

async function saveChangeOnce(storeId: string, fixtureId: string, change: Change): Promise<Outcome> {
  const scope = await scopeFor(storeId, fixtureId);
  const { row, draft } = await loadPlanogram(storeId, fixtureId);
  if (!scope || !row) return NOT_FOUND;
  if (!draft) return CONFLICT;
  const target = change.kind === "add" ? null : draft.placements.find((p) => p.id === change.id);
  if (change.kind !== "add" && !target) return CONFLICT;
  const productId = change.kind === "add" ? change.productId : (target?.productId ?? "");

  let saved: Change = change;
  if (change.kind !== "remove") {
    const fit = (await productFits(storeId, [productId])).get(productId);
    if (!fit) return { status: "invalid", message: "That product is no longer in the library." };
    saved = onRail(change, scope, fit.footprints.side_hung.columns);
    if (saved.kind === "remove") return CONFLICT;
    const refusal = checkPlacement({ ...saved.fields, id: target?.id ?? null }, draft.placements, scope.faces);
    if (refusal) return { status: "invalid", message: refusal.message };
  }
  const id = randomUUID();
  await withStore(storeId, changeStatements(storeId, row, saved, productId, layersAfter(draft.placements, saved), id));
  if (change.kind === "add") return { status: "saved", id };
  return saved === change ? SAVED : { status: "saved", switchedToSideHung: true };
}

export async function discardDraft(storeId: string, fixtureId: string, expectedVersion: number): Promise<Outcome> {
  return inReviewAfterClash(storeId, fixtureId, await discardDraftOnce(storeId, fixtureId, expectedVersion));
}

function discardDraftOnce(storeId: string, fixtureId: string, expectedVersion: number): Promise<Outcome> {
  return attempt(async () => {
    const { row } = await loadPlanogram(storeId, fixtureId);
    if (!row) return NOT_FOUND;
    await withStore(storeId, [
      db.delete(planogramPlacements).where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.planogramId, row.id))),
      // The same statement marks the draft's old rounds as belonging to a draft that is gone.
      guardedWith(
        db
          .update(planograms)
          .set({ hasDraft: false, basedOnVersion: null, ...bumped() })
          .where(and(planogramWhere(storeId, row.id, expectedVersion), eq(planograms.hasDraft, true), notInReview(storeId, row.id)))
          .returning({ id: planograms.id }),
        "planogram",
        endDraftRounds(storeId, row.id, null),
      ),
    ]);
    return SAVED;
  });
}

// The due date is one last-write-wins field, unrelated to placements: no version
// bump or check, so it never refuses or disturbs a draft edit. Two first uses
// both insert and the unique fixture index refuses one.
export function setDueDate(storeId: string, fixtureId: string, dueDate: string | null): Promise<Outcome> {
  return attempt(async () => {
    if (!(await scopeFor(storeId, fixtureId))) return NOT_FOUND;
    const { row } = await loadPlanogram(storeId, fixtureId);
    await withStore(storeId, [
      row
        ? guarded(
            db
              .update(planograms)
              .set({ dueDate, updatedAt: new Date() })
              .where(and(eq(planograms.storeId, storeId), eq(planograms.id, row.id)))
              .returning({ id: planograms.id }),
            "planogram",
          )
        : db.insert(planograms).values({ id: randomUUID(), storeId, fixtureId, dueDate }),
    ]);
    return SAVED;
  });
}
