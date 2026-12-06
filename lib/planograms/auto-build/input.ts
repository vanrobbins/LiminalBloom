// What the Auto-Build actions receive, parsed before use (0.8.8 spec §5.1).

import { z } from "zod";

import { PRESENTATIONS } from "@/lib/products/footprint";

import { MAX_DEPTH } from "../layers";
import { placementFields } from "../schemas";
import { MAX_PIECES } from "../types";

import { MAX_FACES, MAX_GUIDANCE, MAX_ITEMS, MAX_PRODUCTS } from "./types";

const mode = z.enum(["fill", "rearrange"]);
const faceIds = z.array(z.uuid()).min(1).max(MAX_FACES);
const dims = z.int().min(0).max(100);

/** The ids are unique after parsing: a repeat is the same pick twice. */
/** A row Undo puts back: what a draft row holds, with its depth. */
const restoredRowSchema = placementFields.omit({ place: true }).extend({ productId: z.uuid(), depth: z.int().min(0).max(MAX_DEPTH + 1) });

const unique = (ids: string[]) => [...new Set(ids)];

export const autoBuildInput = z.object({
  faceIds: faceIds.transform(unique),
  productIds: z.array(z.uuid()).min(1).max(MAX_PRODUCTS).transform(unique),
  mode,
  guidance: z.string().trim().max(MAX_GUIDANCE),
});
export type AutoBuildInput = z.infer<typeof autoBuildInput>;

export const acceptInput = z.object({
  mode,
  faceIds: faceIds.transform(unique),
  baseVersion: z.int().min(1).nullable(),
  replaces: z.array(z.object({ id: z.uuid(), version: z.int().min(1) })).max(400).nullable(),
  placements: z
    .array(
      z.object({
        productId: z.uuid(),
        faceId: z.uuid(),
        presentation: z.enum(PRESENTATIONS),
        col: dims,
        row: dims,
        colSpan: z.int().min(1).max(100),
        rowSpan: z.int().min(1).max(100),
        pieceCount: z.int().min(1).max(MAX_PIECES),
      }),
    )
    .min(1)
    .max(MAX_ITEMS),
});
export type AcceptInput = z.infer<typeof acceptInput>;

export const undoInput = z.object({
  version: z.int().min(1),
  added: z.array(z.uuid()).max(MAX_ITEMS),
  removed: z.array(restoredRowSchema).max(400),
});
export type UndoInput = z.infer<typeof undoInput>;
