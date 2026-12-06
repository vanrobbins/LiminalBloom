// What Auto-Build passes around (0.8.8 spec §4.3, §5). Pure and client-safe: types and constants only.

import type { Presentation } from "@/lib/products/footprint";

export type AutoBuildMode = "fill" | "rearrange";

export const MAX_PRODUCTS = 40;
export const MAX_FACES = 12;
export const MAX_GUIDANCE = 300;
/** A reply is read up to this many placements; the rest are ignored. */
export const MAX_ITEMS = 200;

/** One placement the checks accepted: spans come from the product's footprint, never from the model. `key` is the client's handle (Leave out). */
export type ProposedPlacement = {
  key: string;
  productId: string;
  faceId: string;
  presentation: Presentation;
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
  pieceCount: number;
};

/** A picked product (or a model suggestion) that is not in the proposal, with the one reason it reads as. */
export type LeftOut = { productId: string | null; name: string; faceLabel: string | null; reason: string };

/** A placement Rearrange would remove: its id and the version it had when the proposal was made. */
export type Replaced = { id: string; version: number };

export type Proposal = {
  requestId: string;
  mode: AutoBuildMode;
  faceIds: string[];
  baseVersion: number | null;
  /** Rearrange over a draft: the picked faces' rows with their versions. Null: there was no draft yet (Accept starts one, and the faces are what that draft holds); Fill: empty. */
  replaces: Replaced[] | null;
  placements: ProposedPlacement[];
  leftOut: LeftOut[];
  /** Suggestions that named something outside the picked products or faces, or could not be read. */
  unmatched: number;
  note: string | null;
};
