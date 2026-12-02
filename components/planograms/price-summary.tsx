// What the products on this planogram are worth on average (0.7.7 spec §4.3): the fixture and each face, plainly
// and by space. Read from the items on screen, so a draft is live and a past version shows today's prices. A product
// with no price is left out; the block is hidden when nothing is priced.

import { NameTip } from "@/components/ui/tooltip";
import { priceAverages, type PriceAverage } from "@/lib/planograms/price-averages";
import type { PlanogramFace } from "@/lib/planograms/types";
import { formatPrice } from "@/lib/products/price";

import type { GridItem } from "./grid-items";

type PriceSummaryProps = { items: readonly GridItem[]; faces: readonly PlanogramFace[]; pastVersion?: boolean };

const BY_SPACE_TIP = "Each product counts once for every cell it takes, so a wide product weighs more.";

function Figures({ average }: { average: PriceAverage }) {
  return (
    <dl className="grid gap-x-3 gap-y-1 text-sm [grid-template-columns:auto_1fr]">
      <dt className="text-ink-muted">Average</dt>
      <dd className="font-mono text-ink">{average.averageCents == null ? "" : formatPrice(average.averageCents)}</dd>
      <dt className="text-ink-muted">
        <NameTip label={BY_SPACE_TIP}>
          <span tabIndex={0}>By space</span>
        </NameTip>
      </dt>
      <dd className="font-mono text-ink">{average.bySpaceCents == null ? "" : formatPrice(average.bySpaceCents)}</dd>
    </dl>
  );
}

const Partial = ({ average }: { average: PriceAverage }) =>
  average.priced < average.total ? (
    <p className="text-sm text-ink-muted">
      {average.priced} of {average.total} products priced
    </p>
  ) : null;

export function PriceSummary({ items, faces, pastVersion = false }: PriceSummaryProps) {
  const prices: Record<string, number | null | undefined> = {};
  for (const item of items) prices[item.productId] = item.priceCents;
  const { fixture, faces: perFace } = priceAverages(items, faces.map((f) => f.faceId), prices);
  if (fixture.priced === 0) return null;

  const shown = faces.length > 1 ? perFace.filter((f) => f.priced > 0) : [];
  return (
    <section aria-labelledby="price-summary" className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-raised p-4">
      <h2 id="price-summary" className="text-sm font-medium text-ink">
        Prices
      </h2>
      <Figures average={fixture} />
      <Partial average={fixture} />
      {shown.map((face) => (
        <div key={face.faceId} className="flex flex-col gap-1 border-t border-line-subtle pt-2">
          <h3 className="text-sm font-medium text-ink">{faces.find((f) => f.faceId === face.faceId)?.label}</h3>
          <Figures average={face} />
          <Partial average={face} />
        </div>
      ))}
      {pastVersion ? <p className="text-sm text-ink-muted">At today&apos;s prices</p> : null}
    </section>
  );
}
