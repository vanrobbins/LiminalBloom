// A product in the library (Part 2 spec §6): browsing, so the photo comes
// first and large, then name, category and status. The whole card opens the
// product. Search has its own card (components/search/search-card.tsx), which
// puts where the product goes first.
//
// No page uses it since Products and Search merged (Week 6.5): the merged
// screen shows the location-first card. Kept on purpose until the dashboard
// spec decides whether Home's catalog cards are photo-first (DECISIONS 11-02).

import Link from "next/link";

import { StatusBadge } from "@/components/ui/status-badge";
import { productDetails } from "@/lib/products/display";
import type { ProductRow } from "@/lib/products/queries";
import { onHandText } from "@/lib/products/stock-text";

import { ProductImage } from "./product-image";

export function ProductCard({ product }: { product: ProductRow }) {
  return (
    <Link
      href={`/products/${product.id}`}
      data-product-card
      className="flex h-full flex-col overflow-hidden rounded-lg border border-line-subtle bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <div className="aspect-5/6 w-full bg-surface">
        <ProductImage productId={product.id} name={product.name} categoryName={product.categoryName} imageKey={product.imageKey} swatch={product.swatch} texture={product.texture} colorWord={product.color} size="fill" decorative />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <span data-product-name className="font-medium text-ink wrap-break-word">
          {product.name}
        </span>
        <span className="text-sm text-ink-muted">
          {[product.categoryName, productDetails(product)].filter(Boolean).join(" · ")}
        </span>
        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-sm text-ink-muted">
          <StatusBadge status={product.status} />
          {onHandText(product.stock) ? <span data-on-hand>{onHandText(product.stock)}</span> : null}
        </span>
      </div>
    </Link>
  );
}
