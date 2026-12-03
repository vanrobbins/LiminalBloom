// A published version's placements (spec §3.1). Checked by the same schema on
// the way in and on the way out, so a bad row can never reach a screen.

import { z } from "zod";

import { FACE_SIDES } from "@/lib/layout/types";
import { MAX_COLUMNS, MAX_ROWS } from "@/lib/feet";
import { PRESENTATIONS } from "@/lib/products/footprint";

import { MAX_DEPTH } from "./layers";
import { MAX_PIECES, type PlacementView, type PlanogramFace, type SnapshotEntry } from "./types";

const col = z.int().min(0).max(MAX_COLUMNS - 1);
const row = z.int().min(0).max(MAX_ROWS - 1);
const colSpan = z.int().min(1).max(MAX_COLUMNS);
const rowSpan = z.int().min(1).max(MAX_ROWS);

export const snapshotSchema = z.array(
  z.object({
    faceId: z.uuid(),
    faceLabel: z.string(),
    side: z.enum(FACE_SIDES),
    fixtureId: z.uuid(),
    fixtureName: z.string(),
    productId: z.uuid(),
    productName: z.string(),
    styleNumber: z.string().nullable(),
    brand: z.string().nullish(),
    presentation: z.enum(PRESENTATIONS),
    col,
    row,
    colSpan,
    rowSpan,
    pieceCount: z.int().min(1).max(MAX_PIECES),
    // Versions from before hung layers have none: 0, and nothing overlapped then.
    depth: z.int().min(0).max(MAX_DEPTH).optional(),
  }),
);

type Old = { faceId?: unknown; presentation?: unknown; col?: unknown; row?: unknown; colSpan?: unknown; rowSpan?: unknown };

/**
 * Versions published before 0.7.1c say "hung": a hung entry overlapping another hung one on its face was a layer
 * (face-out), any other was side-hung. Read-only: published snapshots are never rewritten.
 */
export function mapLegacyHung(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  const rows = raw as Old[];
  const hung = rows.filter((r) => r && typeof r === "object" && r.presentation === "hung");
  if (hung.length === 0) return raw;
  const num = (v: unknown) => (typeof v === "number" ? v : 0);
  const overlaps = (a: Old, b: Old) =>
    a !== b && a.faceId === b.faceId && num(a.col) < num(b.col) + num(b.colSpan) && num(b.col) < num(a.col) + num(a.colSpan) && num(a.row) < num(b.row) + num(b.rowSpan) && num(b.row) < num(a.row) + num(a.rowSpan);
  return rows.map((r) => (hung.includes(r) ? { ...r, presentation: hung.some((o) => overlaps(r, o)) ? "face_out" : "side_hung" } : r));
}

/**
 * A table is folded only (0.7.9.5 D1), but published versions are never rewritten: an entry on a table face that says
 * otherwise reads as folded. `tableFaceIds` is the store's table faces, from the caller's own query.
 */
function foldOnTables(raw: unknown, tableFaceIds: ReadonlySet<string>): unknown {
  if (!Array.isArray(raw) || tableFaceIds.size === 0) return raw;
  return (raw as Old[]).map((r) => (r && typeof r === "object" && typeof r.faceId === "string" && tableFaceIds.has(r.faceId) && r.presentation !== "folded" ? { ...r, presentation: "folded" } : r));
}

export function parseSnapshot(raw: unknown, tableFaceIds?: ReadonlySet<string>): SnapshotEntry[] {
  const legacy = mapLegacyHung(raw);
  return snapshotSchema.parse(tableFaceIds ? foldOnTables(legacy, tableFaceIds) : legacy);
}

export function buildSnapshot(placements: readonly PlacementView[], faces: readonly PlanogramFace[]): SnapshotEntry[] {
  const order = new Map(faces.map((f, i) => [f.faceId, i]));
  const entries = placements.map((p): SnapshotEntry => {
    const face = faces.find((f) => f.faceId === p.faceId);
    if (!face) throw new Error(`Placement ${p.id} is on a face outside this planogram.`);
    return {
      faceId: p.faceId,
      faceLabel: face.label,
      side: face.side,
      fixtureId: face.fixtureId,
      fixtureName: face.fixtureName,
      productId: p.productId,
      productName: p.productName,
      styleNumber: p.styleNumber,
      brand: p.brand,
      presentation: p.presentation,
      col: p.col,
      row: p.row,
      colSpan: p.colSpan,
      rowSpan: p.rowSpan,
      pieceCount: p.pieceCount,
      depth: p.depth,
    };
  });
  return snapshotSchema.parse(
    entries.sort((a, b) => (order.get(a.faceId) ?? 0) - (order.get(b.faceId) ?? 0) || a.row - b.row || a.col - b.col),
  );
}
