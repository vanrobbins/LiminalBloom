// What the products on this planogram are worth on average (0.7.7 spec §4.3): the fixture and each face, plainly
// and by space. Read from the items on screen, so a draft is live and a past version shows today's prices. A product
// with no price is left out; the block is hidden when nothing is priced.

import { NameTip } from "@/components/ui/tooltip";
import { priceAverages, type PriceAverage } from "@/lib/planograms/price-averages";
import type { PlanogramFace } from "@/lib/planograms/types";
import { formatPrice } from "@/lib/products/price";

import type { GridItem } from "./grid-items";

type PriceSummaryProps = { items: readonly GridItem[]; faces: readonly PlanogramFace[]; pastVersion?: boolean };

const BY_SPACE_TIP = "Weighted by the space each product takes on the fixture";

function Figures({ average }: { average: PriceAverage }) {
  return (
    <dl className="grid items-baseline gap-x-3 gap-y-1 text-sm [grid-template-columns:auto_1fr]">
      <dt className="text-ink-muted">Average</dt>
      <dd className="font-mono tabular-nums text-ink">{average.averageCents == null ? "" : formatPrice(average.averageCents)}</dd>
      <dt className="text-ink-muted">
        <NameTip label={BY_SPACE_TIP}>
          <button type="button" className="inline-flex min-h-11 items-center">By space</button>
        </NameTip>
      </dt>
      <dd className="font-mono tabular-nums text-ink">{average.bySpaceCents == null ? "" : formatPrice(average.bySpaceCents)}</dd>
    </dl>
  );
}

const Partial = ({ average }: { average: PriceAverage }) =>
  average.priced < average.total ? (
    <p className="text-sm text-ink-muted">
      {average.priced} of {average.total} products priced
    </p>
  ) : null;

const Group = ({ label, children, first = false }: { label: string; children: React.ReactNode; first?: boolean }) => (
  <div className={first ? "flex flex-col gap-1" : "flex flex-col gap-1 border-t border-line-subtle pt-2"}>
    <h3 className="text-sm font-medium text-ink">{label}</h3>
    {children}
  </div>
);

export function PriceSummary({ items, faces, pastVersion = false }: PriceSummaryProps) {
  // A product's price is the first one any placement of it carries, so an unpriced or stale copy never hides a priced one.
  const prices: Record<string, number | null | undefined> = {};
  for (const item of items) prices[item.productId] ??= item.priceCents ?? undefined;
  const { fixture, faces: perFace } = priceAverages(items, faces.map((f) => f.faceId), prices);
  if (fixture.priced === 0) return null;

  const labelOf = (faceId: string) => faces.find((f) => f.faceId === faceId)?.label ?? "";
  const many = faces.length > 1;
  return (
    <section aria-labelledby="price-summary" className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-raised p-4">
      <h2 id="price-summary" className="text-sm font-medium text-ink">
        Prices
      </h2>
      <Group label={many ? "Whole fixture" : labelOf(faces[0]?.faceId)} first>
        <Figures average={fixture} />
        <Partial average={fixture} />
      </Group>
      {many
        ? perFace
            .filter((face) => face.total > 0)
            .map((face) => (
              <Group key={face.faceId} label={labelOf(face.faceId)}>
                {face.priced > 0 ? (
                  <>
                    <Figures average={face} />
                    <Partial average={face} />
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">No prices</p>
                )}
              </Group>
            ))
        : null}
      {pastVersion ? <p className="text-sm text-ink-muted">At today&apos;s prices</p> : null}
    </section>
  );
}
