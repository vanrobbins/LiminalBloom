// The colorway a catalog card or sheet is showing (0.7.4 spec §12.3): the row is the style's first (or matched) colorway
// and carries every colorway with its own "carried in" count, so a dot switches by lookup.

import type { CatalogRow } from "@/lib/catalog/queries";

export function catalogViewOf(row: CatalogRow, colorwayId: string | undefined): CatalogRow {
  if (!colorwayId || colorwayId === row.id) return row;
  const pick = row.colorways?.find((c) => c.id === colorwayId);
  return pick ? { ...pick, colorways: row.colorways, ...(row.styleId ? { styleId: row.styleId } : {}) } : row;
}
