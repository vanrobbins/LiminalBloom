// The replies both import actions share (0.8.6 spec §4.4): the guard has already named the target; the payload
// is parsed here, never trusted, and the write re-checks every row.

import "server-only";

import type { CatalogCategory } from "./fields";
import type { ImportExisting, SkippedRow } from "./check";
import { MAX_CATALOG_PRODUCTS } from "./limits";
import { importPayload } from "./payload";
import { importProducts, importSetup, type ImportTarget } from "./write";

export type SetupReply = { status: "ok"; categories: CatalogCategory[]; existing: ImportExisting } | { status: "forbidden" } | { status: "set-by-company" };
export type ImportReply =
  | { status: "saved"; imported: number; skipped: SkippedRow[] }
  | { status: "invalid"; message: string }
  | { status: "forbidden" }
  | { status: "set-by-company" };

export const tooManyImports = "You have imported a lot this hour. Try again in a few minutes.";
export const overCap = `A catalog holds up to ${MAX_CATALOG_PRODUCTS.toLocaleString("en-US")} products. This import would go past that, so nothing was added.`;
export const unreadablePayload = "Couldn't read that import. Reload the page and try again.";

export function setupReply(target: ImportTarget): Promise<SetupReply> {
  return importSetup(target);
}

export async function importReply(target: ImportTarget, raw: unknown): Promise<ImportReply> {
  const parsed = importPayload.safeParse(raw);
  if (!parsed.success) return { status: "invalid", message: unreadablePayload };
  const out = await importProducts(target, parsed.data);
  return out.status === "over-cap" ? { status: "invalid", message: overCap } : out;
}
