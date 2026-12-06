// Checking what the model proposed (0.8.8 spec §5.4). Pure; used by the Build action, by the preview's re-check and, server side again, on Accept.
// The model is trusted for nothing but a product, a face, a presentation, a corner and a count: refs are mapped through the server's own
// table, spans come from the product's footprint, every row passes `checkPlacement`, and no row may share a cell with anything else
// (stricter than the builder, which lets face-out layer: Auto-Build never makes a layer, so every accepted row is depth 0).

import type { Presentation } from "@/lib/products/footprint";
import { cellsOverlap } from "@/lib/products/placement";

import { checkPlacement, type Neighbour } from "../rules";
import type { PlanogramFace, ProductFit } from "../types";
import type { ParsedItem } from "./parse";
import type { LeftOut, ProposedPlacement } from "./types";

export const NOT_PLACED = "Not placed by Auto-Build";
export const SPOT_TAKEN = "Spot taken since";
const DIDNT_FIT = "Didn't fit there";

/** What the check needs of one candidate: the model's choices only. */
export type Candidate = { productId: string; faceId: string; presentation: Presentation; col: number; row: number; pieces: number };

export type CheckInput = {
  items: readonly ParsedItem[];
  faceByRef: ReadonlyMap<string, string>;
  productByRef: ReadonlyMap<string, string>;
  /** Every face the planogram covers (checkPlacement looks the face up here). */
  faces: readonly PlanogramFace[];
  /** The picked faces only: a placement on another face is unmatched. */
  faceIds: readonly string[];
  /** Placements already on the picked faces that new ones must stay clear of (Fill: the base; Rearrange: nothing on them). */
  kept: readonly Neighbour[];
  fits: ReadonlyMap<string, ProductFit>;
  /** The picked products, in the order the person picked them. */
  productIds: readonly string[];
  /** Items the parser could not read. */
  unmatched?: number;
};

export type CheckResult = { placements: ProposedPlacement[]; leftOut: LeftOut[]; unmatched: number };

/** The presentation a face takes in place of one it refuses: folded hangs on a frame rack, hanging folds on a table (0.7.9.5). Otherwise as asked. */
export function presentationOn(face: PlanogramFace, asked: Presentation): Presentation {
  if (face.fixtureType === "frame_rack" && asked === "folded") return "side_hung";
  if (face.fixtureType === "table" && asked !== "folded") return "folded";
  return asked;
}

/** Spans for a presentation from the product's footprint; a frame rack's rail is one row high. */
export function spansFor(face: PlanogramFace, fit: ProductFit, presentation: Presentation): { colSpan: number; rowSpan: number } {
  const { columns, rows } = fit.footprints[presentation];
  return { colSpan: columns, rowSpan: face.fixtureType === "frame_rack" ? 1 : rows };
}

/** Why a spot is refused, or null: `checkPlacement`'s own words, then the strict no-shared-cell rule. */
export function refusalAt(fields: Omit<ProposedPlacement, "key" | "productId">, others: readonly Neighbour[], faces: readonly PlanogramFace[]): string | null {
  const refusal = checkPlacement({ ...fields, id: null }, others, faces);
  if (refusal) {
    if (refusal.kind === "overlap") return `Blocked by ${others.find((o) => o.id === refusal.blockerId)?.productName ?? "another product"}`;
    return refusal.kind === "face" || refusal.kind === "pieces" ? DIDNT_FIT : refusal.message;
  }
  const blocker = others.find((o) => o.faceId === fields.faceId && cellsOverlap(fields, o));
  return blocker ? `Blocked by ${blocker.productName}` : null;
}

const asNeighbour = (p: ProposedPlacement, name: string): Neighbour => ({ id: p.key, faceId: p.faceId, productName: name, presentation: p.presentation, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan });

export function checkProposal(input: CheckInput): CheckResult {
  const picked = new Set(input.faceIds);
  const pickedProducts = new Set(input.productIds);
  const placements: ProposedPlacement[] = [];
  const others: Neighbour[] = [...input.kept];
  const firstReason = new Map<string, LeftOut>();
  let unmatched = input.unmatched ?? 0;

  for (const item of input.items) {
    const productId = input.productByRef.get(item.p);
    const faceId = input.faceByRef.get(item.f);
    const face = input.faces.find((f) => f.faceId === faceId);
    const fit = productId ? input.fits.get(productId) : undefined;
    if (!productId || !pickedProducts.has(productId) || !faceId || !picked.has(faceId) || !face || !fit) {
      unmatched += 1;
      continue;
    }
    const presentation = presentationOn(face, item.presentation);
    const fields = { faceId, presentation, col: item.col, row: item.row, ...spansFor(face, fit, presentation), pieceCount: item.pieces };
    const reason = refusalAt(fields, others, input.faces);
    if (reason) {
      if (!firstReason.has(productId)) firstReason.set(productId, { productId, name: fit.name, faceLabel: face.label, reason });
      continue;
    }
    const placement: ProposedPlacement = { key: `proposed-${placements.length}`, productId, ...fields };
    placements.push(placement);
    others.push(asNeighbour(placement, fit.name));
  }

  const placed = new Set(placements.map((p) => p.productId));
  const leftOut: LeftOut[] = [];
  for (const id of input.productIds) {
    if (placed.has(id)) continue;
    const name = input.fits.get(id)?.name;
    if (name === undefined) continue;
    leftOut.push(firstReason.get(id) ?? { productId: id, name, faceLabel: null, reason: NOT_PLACED });
  }
  return { placements, leftOut, unmatched };
}

/**
 * The same rules over rows already read once (the preview against a peer's draft; Accept against the draft as it is then). Spans are the rows' own:
 * the caller has already compared them with the footprints where the rows came from a request. In order, first wins; a row refused here is returned with why.
 */
export function recheckPlacements(
  rows: readonly ProposedPlacement[],
  kept: readonly Neighbour[],
  faces: readonly PlanogramFace[],
  nameOf: (productId: string) => string,
): { accepted: ProposedPlacement[]; refused: { placement: ProposedPlacement; reason: string }[] } {
  const others: Neighbour[] = [...kept];
  const accepted: ProposedPlacement[] = [];
  const refused: { placement: ProposedPlacement; reason: string }[] = [];
  for (const row of rows) {
    const reason = refusalAt(row, others, faces);
    if (reason) {
      // A row that fit when it was proposed and clashes now was taken by someone since.
      refused.push({ placement: row, reason: reason.startsWith("Blocked by") ? SPOT_TAKEN : reason });
      continue;
    }
    accepted.push(row);
    others.push(asNeighbour(row, nameOf(row.productId)));
  }
  return { accepted, refused };
}
