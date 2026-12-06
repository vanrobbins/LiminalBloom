// What the grid and the list draw, from a version or from the draft, and which
// face they open on.

import { spotKey } from "@/lib/planograms/adjust";
import type { Presentation } from "@/lib/products/footprint";
import type { Cells } from "@/lib/products/location-label";
import type { DraftState, PlacementView, PlanogramScope, ProductLook, SnapshotEntry } from "@/lib/planograms/types";

export type GridItem = Cells & {
  id: string;
  faceId: string;
  productId: string;
  productName: string;
  styleNumber: string | null;
  brand?: string | null;
  presentation: Presentation;
  pieceCount: number;
  /** Front to back on a shared rail, 0 = front (layers.ts); a version from before has none. */
  depth?: number;
  /** A published Quick Adjust put this product here: the monthly draft has the original, so this tile can't be moved or edited from the Published view. */
  adjusted?: true;
  /** Auto-Build's proposal (0.8.8): a tile that is not saved yet, drawn dashed with a "New" tag; its id is the proposal row's key. */
  proposed?: true;
  /** Fill's base tiles while a proposal is open: dimmed so the new ones read first. */
  dimmed?: true;
  /** The Quick Adjust page only: this tile shows a replacement (with the product it replaces) or stands empty (with the product it was). */
  adjust?: { kind: "replaced"; from: string } | { kind: "empty"; was: string } | { kind: "changed" };
} & ProductLook;

/**
 * A product deleted since publishing has no look: it keeps its snapshot name and draws the default shape, neutral.
 * `marks` carries each product's status so the tile can say sold out or on sale: the Published view only, never a past version or the map.
 * `replaced` holds the spots a published Quick Adjust put a different product on (`replacedSpots`).
 */
export function itemsFromSnapshot(entries: readonly SnapshotEntry[], looks: Readonly<Record<string, ProductLook>>, marks = false, replaced: ReadonlySet<string> = new Set()): GridItem[] {
  return entries.map((e, i) => {
    const look = looks[e.productId];
    return { ...e, id: `v-${i}`, ...(replaced.has(spotKey(e)) ? { adjusted: true as const } : {}), imageKey: look?.imageKey ?? null, categoryName: look?.categoryName ?? "", swatch: look?.swatch, texture: look?.texture, colorWord: look?.colorWord, priceCents: look?.priceCents, ...(marks && look?.status ? { status: look.status } : {}) };
  });
}

export function itemsFromDraft(placements: readonly PlacementView[]): GridItem[] {
  return placements.map((p) => ({ ...p }));
}

/** The face holding ?product (the draft first, as it opens on the draft, else the shown version), else the first face. */
export function startFace(scope: PlanogramScope, shown: readonly SnapshotEntry[], draft: DraftState | null, productId: string | null): string {
  const holder = productId ? (draft?.placements.find((p) => p.productId === productId) ?? shown.find((p) => p.productId === productId)) : undefined;
  return scope.faces.find((f) => f.faceId === holder?.faceId)?.faceId ?? scope.faces[0].faceId;
}
