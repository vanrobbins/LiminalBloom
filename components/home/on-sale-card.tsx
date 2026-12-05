// "On sale" (0.8.5, products.sale): how many carried products are on sale, and the latest few.
// Each row links to its product; the count links to the filtered list. Hidden at zero (shownCards).

import { Tag } from "lucide-react";
import Link from "next/link";

import { CARD_TITLE } from "@/lib/home/card-text";
import type { OnSale } from "@/lib/home/types";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const LINK = "flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle";

export function OnSaleCard({ onSale }: { onSale: OnSale }) {
  const { count, rows } = onSale;
  return (
    <HomeCard title={CARD_TITLE.onSale} icon={Tag}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        <li>
          <Link href="/products?status=on_sale" className={`${LINK} tabular-nums`}>
            {count} {count === 1 ? "product" : "products"} on sale
            <RowChevron />
          </Link>
        </li>
        {rows.map((p) => (
          <li key={p.id}>
            <Link href={`/products?status=on_sale&sort=updated&open=${p.id}`} className={`${LINK} text-sm`}>
              {p.color ? `${p.name} · ${p.color}` : p.name}
              <RowChevron />
            </Link>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
