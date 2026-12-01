// Input for the style and size writes (0.7.4 spec §12), parsed before use (CODESTYLE TypeScript rule 5).

import { z } from "zod";

export const MAX_SIZES_PER_ADD = 30;

export const styleName = z.string().trim().min(1, "Enter a name.").max(80, "Keep the name under 80 characters.");
/** Blank saves as null, so no style holds an empty number. */
export const styleNumber = z
  .string()
  .trim()
  .max(40, "Keep the style number under 40 characters.")
  .nullable()
  .transform((value) => (value ? value : null));

export const sizeLabel = z.string().trim().min(1, "Enter a size.").max(20, "Keep the size under 20 characters.");
export const sizeSku = z
  .string()
  .trim()
  .max(40, "Keep the SKU under 40 characters.")
  .nullable()
  .default(null)
  .transform((value) => (value ? value : null));

export const sizeInput = z.object({ label: sizeLabel, sku: sizeSku });
export type SizeInput = z.infer<typeof sizeInput>;
export const sizesInput = z.array(sizeInput).min(1).max(MAX_SIZES_PER_ADD);

export const version = z.int().min(1);
