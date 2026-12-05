// The Sold out card (0.7.0.9 Quick Adjust, spec Q6; 0.8.5 products.stock), in two parts that each show only to a viewer who may
// see them: the carried sold-out products (the count and the latest few, each opening its product), and "still on display",
// the sold-out products that still have a floor location, the gap Quick Adjust closes (the location sheet there carries the
// Quick Adjust icon for each place). The card hides when both are empty (shownCards).

import { PackageX } from "lucide-react";
import Link from "next/link";

import type { SoldOut } from "@/lib/home/types";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const LINK = "flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle";

export function SoldOutCard({ soldOut }: { soldOut: SoldOut }) {
  const { list, onDisplay } = soldOut;
  return (
    <HomeCard title={CARD_TITLE.soldOut} icon={PackageX}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {list && list.count > 0 ? (
          <>
            <li>
              <Link href="/products?status=sold_out" className={`${LINK} tabular-nums`}>
                {list.count} {list.count === 1 ? "product" : "products"} sold out
                <RowChevron />
              </Link>
            </li>
            {list.rows.map((p) => (
              <li key={p.id}>
                <Link href={`/products?status=sold_out&sort=updated&open=${p.id}`} className={`${LINK} text-sm`}>
                  {p.color ? `${p.name} · ${p.color}` : p.name}
                  <RowChevron />
                </Link>
              </li>
            ))}
          </>
        ) : null}
        {onDisplay && onDisplay > 0 ? (
          <li>
            <Link href="/products?status=sold_out&place=floor" className={`${LINK} tabular-nums`}>
              {onDisplay} sold-out {onDisplay === 1 ? "product" : "products"} still on display
              <RowChevron />
            </Link>
          </li>
        ) : null}
      </ul>
    </HomeCard>
  );
}
