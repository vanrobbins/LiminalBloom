// Where something goes when the person doesn't say (Part 2 spec §4 "Add",
// "Move to face…"): the first open spot that fits, faces in the order given
// (the shown face first), top-left first, by placement.ts's own rule.

import type { Presentation } from "@/lib/products/footprint";
import { firstFreeSpot } from "@/lib/products/placement";

import { checkPlacement, type Neighbour } from "../rules";
import type { PlacementFields, PlanogramFace, ProductFit } from "../types";

export function firstOpenSpot(
  faces: readonly PlanogramFace[],
  others: readonly Neighbour[],
  size: { colSpan: number; rowSpan: number },
  excludeId: string | null,
): { faceId: string; col: number; row: number } | null {
  for (const face of faces) {
    const taken = others.filter((o) => o.faceId === face.faceId && o.id !== excludeId);
    const spot = firstFreeSpot(face, taken, { columns: size.colSpan, rows: size.rowSpan });
    if (spot) return { faceId: face.faceId, ...spot };
  }
  return null;
}

/** Racks hang product first (side-hung, then face-out), a table folds only, a frame rack's rail is hanging only (Van 11-22; 0.7.9.5 D1). */
export function presentationsFor(face: PlanogramFace): readonly Presentation[] {
  if (face.fixtureType === "frame_rack") return ["side_hung", "face_out"];
  if (face.fixtureType === "table") return ["folded"];
  return face.fixtureType === "rack" ? ["side_hung", "face_out", "folded"] : ["folded", "side_hung", "face_out"];
}

export function placeNew(faces: readonly PlanogramFace[], others: readonly Neighbour[], product: ProductFit): PlacementFields | null {
  for (const face of faces) {
    for (const presentation of presentationsFor(face)) {
      const { columns, rows } = product.footprints[presentation];
      // A frame rack's rail takes hanging product only, one row high (frame racks spec §3).
      const rail = face.fixtureType === "frame_rack";
      const rowSpan = rail ? 1 : rows;
      const spot = firstOpenSpot([face], others, { colSpan: columns, rowSpan }, null);
      if (spot) return { ...spot, presentation, colSpan: columns, rowSpan, pieceCount: 1 };
    }
  }
  return null;
}

/**
 * Where the person pointed: the product's top-left corner on that cell, in the face's order (presentationsFor), if the rules allow it there
 * (checkPlacement: on the face, clear of everything else); null otherwise, and the caller falls back to placeNew.
 */
export function placeAt(
  faces: readonly PlanogramFace[],
  others: readonly Neighbour[],
  product: ProductFit,
  cell: { faceId: string; col: number; row: number },
): PlacementFields | null {
  const face = faces.find((f) => f.faceId === cell.faceId);
  if (!face) return null;
  for (const presentation of presentationsFor(face)) {
    const { columns, rows } = product.footprints[presentation];
    // A frame rack's rail takes hanging product only, on its one row (frame racks spec §3).
    const rail = face.fixtureType === "frame_rack";
    const fields: PlacementFields = { faceId: face.faceId, presentation, col: cell.col, row: rail ? 0 : cell.row, colSpan: columns, rowSpan: rail ? 1 : rows, pieceCount: 1 };
    if (!checkPlacement({ ...fields, id: null }, others, faces)) return fields;
  }
  return null;
}

/**
 * Duplicate's spot (0.7.8 spec §4.4): the same fields, at the first open spot to the right of `from` on its face, then
 * below it, then the first open spot anywhere (faces in the order given, the shown one first). Every candidate is
 * checked by the rules (checkPlacement); null when nothing fits. `placeNew` is for products with no start hint.
 */
export function placeNear(
  faces: readonly PlanogramFace[],
  others: readonly Neighbour[],
  fields: PlacementFields,
  from: { faceId: string; col: number; row: number; colSpan: number; rowSpan: number },
): PlacementFields | null {
  const fits = (at: { faceId: string; col: number; row: number }): PlacementFields | null => {
    const next = { ...fields, ...at };
    return checkPlacement({ ...next, id: null }, others, faces) ? null : next;
  };
  const beside = fits({ faceId: from.faceId, col: from.col + from.colSpan, row: from.row }) ?? fits({ faceId: from.faceId, col: from.col, row: from.row + from.rowSpan });
  if (beside) return beside;
  for (const face of faces) {
    const spot = firstOpenSpot([face], others, { colSpan: fields.colSpan, rowSpan: fields.rowSpan }, null);
    const next = spot ? fits(spot) : null;
    if (next) return next;
  }
  return null;
}
