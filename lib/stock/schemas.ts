// What the browser sends for a weekly stock log (spec §4.1 step 5). Shape only: the server
// re-checks the products and sizes against the store in lib/stock/report.ts.

import { z } from "zod";

import { MAX_DATA_ROWS, MAX_QUANTITY } from "./limits";

const quantity = z.int().min(0).max(MAX_QUANTITY).nullable();
const header = z.string().max(200).nullable();

export const logLine = z
  .object({
    productId: z.uuid(),
    sizeId: z.uuid().nullable(),
    onHand: quantity,
    sold: quantity,
  })
  .refine((l) => l.onHand !== null || l.sold !== null, "A line needs an on hand or a sold number");

export const submitPayload = z.object({
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fileName: z.string().trim().min(1).max(200),
  // The mapping as header names (SavedMapping): next week's first guess.
  columns: z.object({ product: header, onHand: header, sold: header }),
  skipped: z.int().min(0).max(MAX_DATA_ROWS * 2).default(0),
  lines: z.array(logLine).min(1).max(MAX_DATA_ROWS),
});

export type LogLineInput = z.infer<typeof logLine>;
export type SubmitPayload = z.infer<typeof submitPayload>;
