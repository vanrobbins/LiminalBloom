// The colorway a card or sheet is showing (0.7.4 spec §12.3): the result is the style's first (or matched) colorway and
// carries every colorway's card, so switching is a lookup, never a fetch.

import type { SearchResult } from "@/lib/products/queries";

/** The result as `colorwayId` shows it; the result itself when that is its own colorway or is not in the list. */
export function viewOf(result: SearchResult, colorwayId: string | undefined): SearchResult {
  if (!colorwayId || colorwayId === result.id) return result;
  const pick = result.colorways?.find((c) => c.id === colorwayId);
  if (!pick) return result;
  const { sizes, ...rest } = pick;
  return { ...rest, ...(sizes ? { sizes } : {}), adjustedOff: [], colorways: result.colorways, ...(result.styleId ? { styleId: result.styleId } : {}) };
}
