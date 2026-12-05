// Card 4, "Not placed yet" (0.7.0.6 spec section 4): up to two rows, each a count that links to
// where it is fixed. A row with a zero count is left out. Parts: products (products.edit or
// planograms.draft), fixtures (planograms.draft); the loader gives only the parts the viewer may see.

import { PackageSearch } from "lucide-react";
import Link from "next/link";

import type { NotPlaced } from "@/lib/home/types";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const LINK = "flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle tabular-nums";

export function NotPlacedCard({ notPlaced }: { notPlaced: NotPlaced }) {
  const { products, fixtures } = notPlaced;
  return (
    <HomeCard title={CARD_TITLE.notPlaced} icon={PackageSearch}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {products !== undefined && products > 0 ? (
          <li>
            <Link href="/products?place=unplaced" className={LINK}>
              {products} {products === 1 ? "product" : "products"} not placed
              <RowChevron />
            </Link>
          </li>
        ) : null}
        {fixtures !== undefined && fixtures > 0 ? (
          <li>
            <Link href="/planograms" className={LINK}>
              {fixtures} {fixtures === 1 ? "fixture" : "fixtures"} without a planogram
              <RowChevron />
            </Link>
          </li>
        ) : null}
      </ul>
    </HomeCard>
  );
}
