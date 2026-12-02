// What a planogram's products are worth on average (0.7.7 spec §4.3): per face and for the whole fixture, plainly
// (each product once) and by space (each placement weighted by the cells it takes). Pure, integer cents throughout;
// the one division is the end, rounded half up to the cent. A product with no price is left out, never counted as $0.

export type PriceEntry = { faceId: string; productId: string; colSpan: number; rowSpan: number };

export type PriceAverage = {
  /** Null when nothing in the group is priced. */
  averageCents: number | null;
  bySpaceCents: number | null;
  /** Distinct products with a price, out of all the distinct products in the group. */
  priced: number;
  total: number;
};

export type Prices = Readonly<Record<string, number | null | undefined>>;

/** sum / n to the nearest cent, halves up, with no float in the way. */
const roundedDivision = (sum: number, n: number) => Math.floor((2 * sum + n) / (2 * n));

function averageOf(entries: readonly PriceEntry[], prices: Prices): PriceAverage {
  const products = new Set(entries.map((e) => e.productId));
  const priced = [...products].filter((id) => prices[id] != null);
  const sum = priced.reduce((total, id) => total + (prices[id] as number), 0);
  let weighted = 0;
  let cells = 0;
  for (const e of entries) {
    const cents = prices[e.productId];
    if (cents == null) continue;
    const weight = e.colSpan * e.rowSpan;
    weighted += cents * weight;
    cells += weight;
  }
  return {
    averageCents: priced.length === 0 ? null : roundedDivision(sum, priced.length),
    bySpaceCents: cells === 0 ? null : roundedDivision(weighted, cells),
    priced: priced.length,
    total: products.size,
  };
}

/** The whole fixture and each of `faceIds` (in that order) for the entries on those faces; entries on other faces are ignored. */
export function priceAverages(entries: readonly PriceEntry[], faceIds: readonly string[], prices: Prices): { fixture: PriceAverage; faces: (PriceAverage & { faceId: string })[] } {
  const onScope = entries.filter((e) => faceIds.includes(e.faceId));
  return {
    fixture: averageOf(onScope, prices),
    faces: faceIds.map((faceId) => ({ faceId, ...averageOf(onScope.filter((e) => e.faceId === faceId), prices) })),
  };
}
