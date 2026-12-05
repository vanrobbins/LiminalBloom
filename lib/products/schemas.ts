// Everything that arrives from a form or the search box, parsed before use
// (CODESTYLE TypeScript rule 5). Messages are written for the person filling
// in the form, since they are shown beside the field.

import { z } from "zod";

import { MAX_FOOTPRINT_COLUMNS, MAX_FOOTPRINT_ROWS } from "./footprint";
import { PRICE_FORMAT_MESSAGE, parsePrice } from "./price";

export const PRODUCT_STATUSES = ["in_stock", "sold_out", "on_sale"] as const;
export const PLACES = ["floor", "stockroom", "unplaced"] as const;
export const TEXTURES = ["solid", "stripes", "check", "dots", "denim", "rib"] as const;
export type Texture = (typeof TEXTURES)[number];
export type Place = (typeof PLACES)[number];

const FOOTPRINT_MESSAGE = "Space on the fixture is ½ to 24 ft wide and 1 to 24 rows high.";
const columns = z.int(FOOTPRINT_MESSAGE).min(1, FOOTPRINT_MESSAGE).max(MAX_FOOTPRINT_COLUMNS, FOOTPRINT_MESSAGE);
const rows = z.int(FOOTPRINT_MESSAGE).min(1, FOOTPRINT_MESSAGE).max(MAX_FOOTPRINT_ROWS, FOOTPRINT_MESSAGE);
/** Shown when a typed swatch isn't #rrggbb. */
export const SWATCH_MESSAGE = "Use a colour like #1f3a5c.";
const sizeRange = z.string().trim().max(40, "Keep the size range under 40 characters.");
const text = (label: string, max: number) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);
/** Optional text: blank (or missing) saves as null, so no row holds an empty string. */
const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep ${label} under ${max} characters.`)
    .nullable()
    .default(null)
    .transform((value) => (value ? value : null));

export const footprintInput = z.object({ columns, rows });

/** The price as typed ("48.50", "$1,299", blank): cents or null, or the message beside the field (price.ts). */
const priceField = z
  .string({ error: PRICE_FORMAT_MESSAGE })
  .optional()
  .transform((value, ctx) => {
    const parsed = parsePrice(value);
    if (parsed.ok) return parsed.cents;
    ctx.addIssue({ code: "custom", message: parsed.message });
    return z.NEVER;
  });

export const productFields = z.object({
  name: text("a name", 120),
  /** Optional since 0.7.1c: null when blank. */
  styleNumber: optionalText("a style number", 40),
  /** Optional; shown as "Brand · Style · Colour" where it is set. */
  brand: optionalText("a brand", 60),
  categoryId: z.uuid("Choose a category."),
  color: text("a color", 40),
  /** Null inherits the category's. */
  sizeRange: sizeRange.nullable(),
  status: z.enum(PRODUCT_STATUSES),
  /** A drawing's own colour; null matches the colour word. */
  swatch: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/, SWATCH_MESSAGE)
    .nullable()
    .default(null),
  texture: z.enum(TEXTURES).default("solid"),
  /** Typed dollars in, whole cents out as `priceCents` (below); optional, blank is none (0.7.7). */
  price: priceField,
  overrides: z.object({ side_hung: footprintInput.nullable(), face_out: footprintInput.nullable(), folded: footprintInput.nullable() }),
});
export const productInput = productFields.transform(({ price, ...rest }) => ({ ...rest, priceCents: price }));
export type ProductInput = z.infer<typeof productInput>;

/**
 * One row of a spreadsheet import (0.8.6): the form's own rules for name, style number, brand, color and price,
 * plus a category by name. Used by the preview and again by the server, so both give the form's messages.
 */
export const importRowInput = productFields
  .pick({ name: true, styleNumber: true, brand: true, color: true, price: true })
  .extend({ category: text("a category", 60) })
  .transform(({ price, ...rest }) => ({ ...rest, priceCents: price }));
export type ImportRowInput = z.infer<typeof importRowInput>;

export const categoryInput = z.object({
  name: text("a name", 60),
  sideHungColumns: columns,
  sideHungRows: rows,
  faceOutColumns: columns,
  faceOutRows: rows,
  foldedColumns: columns,
  foldedRows: rows,
  sizeRange: sizeRange.default(""),
});
export type CategoryInput = z.infer<typeof categoryInput>;

export const statusInput = z.enum(PRODUCT_STATUSES);

/** The most categories, or colors, one search takes. The filter chips stop here too. */
export const MAX_FILTER_CHOICES = 20;

/** Best match (text only), Name A–Z, Recently updated, Newest added. */
export const SORTS = ["match", "name", "updated", "added"] as const;
export type Sort = (typeof SORTS)[number];
/** Show more stops here, so a hand-made request can't page forever. */
export const MAX_OFFSET = 1000;

export const searchInput = z.object({
  q: z.string().default("").transform((q) => q.slice(0, 80)),
  categoryIds: z.array(z.uuid()).max(MAX_FILTER_CHOICES).default([]),
  colors: z.array(z.string().trim().max(40)).max(MAX_FILTER_CHOICES).default([]),
  brands: z.array(z.string().trim().max(60)).max(MAX_FILTER_CHOICES).default([]),
  statuses: z.array(z.enum(PRODUCT_STATUSES)).max(3).default([]),
  places: z.array(z.enum(PLACES)).max(3).default([]),
  /** A company store: also list the catalog's products this store does not carry (0.7.3 spec §4.1). */
  wholeCatalog: z.boolean().default(false),
  /** Unset means the default: Best match with text, else Name A–Z. */
  sort: z.enum(SORTS).optional(),
  /** Where Show more starts. Never kept in the URL: a refresh shows the first page. */
  offset: z.int().min(0).max(MAX_OFFSET).default(0),
});
export type SearchInput = z.infer<typeof searchInput>;

/** The first message for each top-level field, for showing beside it. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    errors[key] ??= issue.message;
  }
  return errors;
}
