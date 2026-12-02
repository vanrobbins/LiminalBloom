// What the Add colorway form starts from, shared by the store and company pages so they cannot drift (0.7.7: price).

import type { ColorwayPrefill } from "./styles-read";

export const colorwayOfProps = (sourceId: string, source: Pick<ColorwayPrefill, "name" | "brand" | "categoryId" | "priceCents">) => ({
  sourceId,
  name: source.name,
  brand: source.brand,
  categoryId: source.categoryId,
  priceCents: source.priceCents,
});
