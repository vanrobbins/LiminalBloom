// A product's brand, style, category, color and sizes as a small definition list. The location sheet and the company
// catalog's sheet show the same facts, so they share this.

import { formatPrice } from "@/lib/products/price";
import type { ProductRow } from "@/lib/products/queries";

export function ProductFacts({ product }: { product: Pick<ProductRow, "brand" | "styleNumber" | "categoryName" | "color" | "sizeRange" | "priceCents"> }) {
  return (
    <dl className="grid min-w-52 flex-1 content-start gap-x-3 gap-y-1 text-sm [grid-template-columns:auto_minmax(0,1fr)]">
      {product.brand ? (
        <>
          <dt className="text-ink-muted">Brand</dt>
          <dd className="min-w-0 wrap-break-word text-ink">{product.brand}</dd>
        </>
      ) : null}
      {product.styleNumber ? (
        <>
          <dt className="text-ink-muted">Style</dt>
          <dd className="min-w-0 font-mono whitespace-nowrap text-ink">{product.styleNumber}</dd>
        </>
      ) : null}
      <dt className="text-ink-muted">Category</dt>
      <dd className="min-w-0 wrap-break-word text-ink">{product.categoryName}</dd>
      <dt className="text-ink-muted">Color</dt>
      <dd className="min-w-0 wrap-break-word text-ink">{product.color}</dd>
      {product.priceCents != null ? (
        <>
          <dt className="text-ink-muted">Price</dt>
          <dd className="font-mono text-ink">{formatPrice(product.priceCents)}</dd>
        </>
      ) : null}
      {product.sizeRange ? (
        <>
          <dt className="text-ink-muted">Sizes</dt>
          <dd className="min-w-0 wrap-break-word text-ink">{product.sizeRange}</dd>
        </>
      ) : null}
    </dl>
  );
}
