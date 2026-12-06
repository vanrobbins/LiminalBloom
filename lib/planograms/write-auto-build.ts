// Accepting an Auto-Build (0.8.8 spec §4.5). Server only. The proposal came from a browser, so nothing in it is believed: the spans are compared
// with the product's footprint, every row is checked again against the draft as it is NOW (the same rules and the strict no-overlap rule
// the Build used), and the whole write is one guarded batch: the planogram's version, not in review, the replaced rows counted exactly, then the inserts.
// Undo is the same batch run backwards, only while nothing has changed since. Any guard raising rolls the whole batch back (write-core.ts).

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, sql, type SQLWrapper } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import { planogramPlacements, planograms } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { conflictLabel } from "@/lib/layout/save";
import { cellsOverlap } from "@/lib/products/placement";
import { guarded } from "@/lib/products/write";

import { checkPlacement, type Neighbour } from "./rules";
import { recheckPlacements, spansFor } from "./auto-build/check";
import type { AcceptInput, UndoInput } from "./auto-build/input";
import { sameReplaced } from "./auto-build/overlay";
import type { LeftOut, ProposedPlacement } from "./auto-build/types";
import { productFits } from "./draft-sources";
import { loadPlanogram, type PlanogramRow } from "./queries";
import type { RestoredRow } from "./restore";
import { notInReview } from "./review-sql";
import type { DraftState, PlanogramScope, ProductFit } from "./types";
import { inReviewAfterClash, startDraft } from "./write";
import { bumped, CONFLICT, isClash, planogramWhere, retryingPlanogramClash, scopeFor, type InReview } from "./write-core";

export type Undo = UndoInput;
export type ApplyOutcome =
  | { status: "saved"; started: boolean; placed: number; leftOut: LeftOut[]; undo: Undo }
  | { status: "faces-changed" }
  | { status: "conflict" }
  | { status: "invalid"; message: string }
  | { status: "not-found" }
  | InReview;
export type UndoOutcome = { status: "saved" } | { status: "changed" } | { status: "invalid"; message: string } | { status: "not-found" } | InReview;

export const RELOAD_WORDS = "Couldn't save that. Reload and try again.";

/** `guarded`, but for a statement that must touch exactly `n` rows (guarded itself asserts one). */
export const guardedCount = (query: SQLWrapper, n: number, label: string): BatchItem<"pg"> =>
  db.execute(sql`with changed as ${query} select layout_assert((select count(*) from changed) = ${n}, ${label})`);

const head = (storeId: string, row: PlanogramRow) =>
  guarded(db.update(planograms).set(bumped()).where(and(planogramWhere(storeId, row.id, row.version), eq(planograms.hasDraft, true), notInReview(storeId, row.id))).returning({ id: planograms.id }), "planogram");

/** Deletes exactly these rows at exactly these versions: a row moved or gone since fails the count and rolls the batch back. */
const deleteExactly = (storeId: string, planogramId: string, rows: readonly { id: string; version: number }[]) =>
  guardedCount(
    db
      .delete(planogramPlacements)
      .where(and(eq(planogramPlacements.storeId, storeId), eq(planogramPlacements.planogramId, planogramId), sql`(${planogramPlacements.id}, ${planogramPlacements.version}) in (${sql.join(rows.map((r) => sql`(${r.id}::uuid, ${r.version})`), sql`, `)})`))
      .returning({ id: planogramPlacements.id }),
    rows.length,
    "placement",
  );

const insertRows = (storeId: string, planogramId: string, rows: readonly (RestoredRow & { id: string })[]) =>
  rows.length === 0 ? [] : [db.insert(planogramPlacements).values(rows.map((r) => ({ ...r, storeId, planogramId, depth: r.depth ?? 0 })))];

const asRestored = (p: DraftState["placements"][number]): RestoredRow & { depth: number } => ({ productId: p.productId, faceId: p.faceId, presentation: p.presentation, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan, pieceCount: p.pieceCount, depth: p.depth });
const neighbour = (p: DraftState["placements"][number]): Neighbour => ({ id: p.id, faceId: p.faceId, productName: p.productName, presentation: p.presentation, depth: p.depth, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan });

/** A clash that is the review lock answers "in review"; only a true version clash goes round again. */
async function lockedOrThrow(storeId: string, fixtureId: string, error: unknown): Promise<InReview> {
  if (conflictLabel(error) === "planogram") {
    const waiting = await inReviewAfterClash(storeId, fixtureId, CONFLICT);
    if (waiting.status === "in-review") return waiting;
  }
  throw error;
}

export async function applyAutoBuild(storeId: string, fixtureId: string, input: AcceptInput): Promise<ApplyOutcome> {
  try {
    const scope = await scopeFor(storeId, fixtureId);
    if (!scope) return { status: "not-found" };
    if (!input.faceIds.every((id) => scope.faces.some((f) => f.faceId === id)) || !input.placements.every((p) => input.faceIds.includes(p.faceId))) return { status: "invalid", message: RELOAD_WORDS };
    // A hand-made request is refused before it can start a draft: the spans must be the footprints.
    const fits = await productFits(storeId, input.placements.map((p) => p.productId));
    for (const p of input.placements) {
      const fit = fits.get(p.productId);
      const face = scope.faces.find((f) => f.faceId === p.faceId);
      if (fit && face) {
        const spans = spansFor(face, fit, p.presentation);
        if (spans.colSpan !== p.colSpan || spans.rowSpan !== p.rowSpan) return { status: "invalid", message: RELOAD_WORDS };
      }
    }
    // No draft yet: begin it exactly as the builder's first change does; the rows the model saw are the rows it starts from (base.ts).
    let started = false;
    if (!(await loadPlanogram(storeId, fixtureId)).draft) {
      if ((await startDraft(storeId, fixtureId, input.baseVersion)).status !== "saved") return { status: "conflict" };
      started = true;
    }
    const once = async () => {
      try {
        return await applyOnce(storeId, fixtureId, scope, input, started, fits);
      } catch (error) {
        return lockedOrThrow(storeId, fixtureId, error);
      }
    };
    return await retryingPlanogramClash<ApplyOutcome>(once);
  } catch (error) {
    if (isClash(error)) return { status: "conflict" };
    throw error;
  }
}

async function applyOnce(storeId: string, fixtureId: string, scope: PlanogramScope, input: AcceptInput, started: boolean, fits: ReadonlyMap<string, ProductFit>): Promise<ApplyOutcome> {
  const { row, draft } = await loadPlanogram(storeId, fixtureId);
  if (!row || !draft) return { status: "conflict" };
  const picked = new Set(input.faceIds);
  const replaced = input.mode === "rearrange" ? draft.placements.filter((p) => picked.has(p.faceId)) : [];
  // A started draft holds exactly the rows the model saw; any other draft must still be the one the proposal replaces.
  if (input.mode === "rearrange" && !started && (input.replaces === null || !sameReplaced(input.replaces, replaced.map((p) => ({ id: p.id, version: p.version }))))) return { status: "faces-changed" };
  const kept = draft.placements.filter((p) => !replaced.includes(p));

  const leftOut: LeftOut[] = [];
  const rows: ProposedPlacement[] = [];
  for (const [i, p] of input.placements.entries()) {
    const fit = fits.get(p.productId);
    const face = scope.faces.find((f) => f.faceId === p.faceId);
    if (!fit || !face) {
      leftOut.push({ productId: p.productId, name: fit?.name ?? "Product", faceLabel: face?.label ?? null, reason: "No longer in the library" });
      continue;
    }
    rows.push({ ...p, key: `accept-${i}` });
  }
  const { accepted, refused } = recheckPlacements(rows, kept.map(neighbour), scope.faces, (id) => fits.get(id)?.name ?? "another product");
  for (const r of refused) leftOut.push({ productId: r.placement.productId, name: fits.get(r.placement.productId)?.name ?? "Product", faceLabel: scope.faces.find((f) => f.faceId === r.placement.faceId)?.label ?? null, reason: r.reason });
  if (accepted.length === 0) return { status: "invalid", message: "Nothing fit. Try fewer products or another way to build." };

  const added = accepted.map((p) => ({ id: randomUUID(), productId: p.productId, faceId: p.faceId, presentation: p.presentation, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan, pieceCount: p.pieceCount, depth: 0 }));
  await withStore(storeId, [head(storeId, row), ...(replaced.length > 0 ? [deleteExactly(storeId, row.id, replaced)] : []), ...insertRows(storeId, row.id, added)] as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  return { status: "saved", started, placed: added.length, leftOut, undo: { version: row.version + 1, added: added.map((a) => a.id), removed: replaced.map(asRestored) } };
}

export async function undoAutoBuild(storeId: string, fixtureId: string, input: UndoInput): Promise<UndoOutcome> {
  try {
    const once = async (): Promise<UndoOutcome> => {
      try {
        return await undoOnce(storeId, fixtureId, input);
      } catch (error) {
        return lockedOrThrow(storeId, fixtureId, error);
      }
    };
    return await retryingPlanogramClash<UndoOutcome>(once);
  } catch (error) {
    if (isClash(error)) return { status: "changed" };
    throw error;
  }
}

async function undoOnce(storeId: string, fixtureId: string, input: UndoInput): Promise<UndoOutcome> {
  const scope = await scopeFor(storeId, fixtureId);
  const { row, draft } = await loadPlanogram(storeId, fixtureId);
  if (!scope || !row) return { status: "not-found" };
  // Only while nothing has changed since the Accept: its version is the proof, and every added row must still be there as written.
  if (!draft || draft.planogramVersion !== input.version) return { status: "changed" };
  const added = draft.placements.filter((p) => input.added.includes(p.id));
  if (added.length !== input.added.length || added.some((p) => p.version !== 1)) return { status: "changed" };
  const fits = await productFits(storeId, input.removed.map((r) => r.productId));
  const remaining = draft.placements.filter((p) => !input.added.includes(p.id)).map(neighbour);
  const back: (RestoredRow & { id: string })[] = [];
  for (const r of input.removed) {
    const fit = fits.get(r.productId);
    // What was there goes back as it was, an overlap kept (a draft may hold one from 0.7.9.5); anything else a forged token could ask is refused.
    const refusal = checkPlacement({ ...r, id: null }, [...remaining, ...back.map((b, i) => ({ ...b, id: `back-${i}`, productName: "x" }))], scope.faces);
    if (!fit || (refusal && refusal.kind !== "overlap")) return { status: "invalid", message: RELOAD_WORDS };
    // Rows a builder settled never share a space and a depth; a forged token that does would block Publish.
    const tied = [...remaining, ...back].some((o) => o.faceId === r.faceId && o.depth === r.depth && cellsOverlap(r, o));
    if (tied) return { status: "invalid", message: RELOAD_WORDS };
    back.push({ ...r, id: randomUUID() });
  }
  await withStore(storeId, [head(storeId, row), ...(added.length > 0 ? [deleteExactly(storeId, row.id, added)] : []), ...insertRows(storeId, row.id, back)] as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  return { status: "saved" };
}
