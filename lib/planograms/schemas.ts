// Everything a planogram action receives, parsed before use (CODESTYLE rule 5).

import { z } from "zod";

import { MAX_COLUMNS, MAX_ROWS } from "@/lib/feet";
import { PRESENTATIONS } from "@/lib/products/footprint";
import { TEXTURES } from "@/lib/products/schemas";

import { MAX_DEPTH } from "./layers";
import { EARLIEST_DUE_DATE, MAX_PIECES } from "./types";

const col = z.int().min(0).max(MAX_COLUMNS - 1);
const row = z.int().min(0).max(MAX_ROWS - 1);
const colSpan = z.int().min(1).max(MAX_COLUMNS);
const rowSpan = z.int().min(1).max(MAX_ROWS);

export const placementFields = z.object({
  faceId: z.uuid(),
  presentation: z.enum(PRESENTATIONS),
  col,
  row,
  colSpan,
  rowSpan,
  pieceCount: z.int().min(1).max(MAX_PIECES),
  /** A depth asked for (layers.ts). Not always whole: Undo asks for half a number past the tile it was behind, and the server settles a whole one (past 98 it renumbers). */
  depth: z.number().min(0).max(MAX_DEPTH + 1).optional(),
  /** Undo's ask for a layer (types.ts `Place`): only read to place the row, never stored. */
  place: z.object({ after: z.uuid().nullable(), front: z.array(z.uuid()).max(200), back: z.array(z.uuid()).max(200) }).optional(),
});

export const versionInput = z.int().min(1);

export const changeInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), productId: z.uuid(), fields: placementFields }),
  z.object({ kind: z.literal("update"), id: z.uuid(), version: versionInput, fields: placementFields }),
  z.object({ kind: z.literal("remove"), id: z.uuid(), version: versionInput }),
]);

export const dueDateInput = z.iso
  .date()
  .refine((d) => d >= EARLIEST_DUE_DATE)
  .nullable();

export const summaryInput = z
  .string()
  .trim()
  .max(200)
  .transform((s) => (s === "" ? null : s));

// A draft read back from the live doc (0.7.2b): what the realtime channel carries is checked like anything else that arrives.
const text = z.string().max(200);
export const placementViewSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  faceId: z.uuid(),
  presentation: z.enum(PRESENTATIONS),
  col,
  row,
  colSpan,
  rowSpan,
  pieceCount: z.int().min(1).max(MAX_PIECES),
  version: versionInput,
  depth: z.number().min(0).max(MAX_DEPTH + 1),
  productName: text,
  styleNumber: text.nullable(),
  brand: text.nullish(),
  imageKey: text.nullable(),
  categoryName: text,
  swatch: text.nullish(),
  texture: z.enum(TEXTURES).optional(),
  colorWord: text.optional(),
  priceCents: z.int().nullish(),
  status: text.optional(),
});

export const draftStateSchema = z.object({ planogramVersion: z.int().min(1), placements: z.array(placementViewSchema).max(2000) });
