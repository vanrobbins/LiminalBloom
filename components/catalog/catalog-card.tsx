// A product in the company catalog's list (0.7.3 spec §4.2): photo, name, details, and how many stores carry it. Like a
// store's search card, it opens the product's sheet; unlike it there is no status or place, those are a store's.

import { ProductImage } from "@/components/products/product-image";
import type { CatalogResult } from "@/lib/catalog/queries";
import { productDetails } from "@/lib/products/display";

/** "Carried in 3 of 12 stores", or for a regional manager "Carried in 3 of 4 stores in North". */
export function carriedText(carriedIn: number, storeCount: number, regionName: string | null): string {
  return `Carried in ${carriedIn} of ${storeCount} ${storeCount === 1 ? "store" : "stores"}${regionName ? ` in ${regionName}` : ""}`;
}

type CatalogCardProps = {
  result: CatalogResult;
  storeCount: number;
  regionName: string | null;
  isOpen: boolean;
  onOpen: (productId: string) => void;
  /** Room in the top-right corner for the ⋯ menu beside it. */
  hasMenu?: boolean;
};

export function CatalogCard({ result, storeCount, regionName, isOpen, onOpen, hasMenu = false }: CatalogCardProps) {
  return (
    <button
      type="button"
      data-result-id={result.id}
      aria-current={isOpen ? "true" : undefined}
      onClick={() => onOpen(result.id)}
      className={`flex h-full w-full flex-col gap-3 rounded-lg border ${hasMenu ? "pr-16" : ""} border-line-subtle bg-raised p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-[current=true]:border-ink aria-[current=true]:ring-2 aria-[current=true]:ring-brand`}
    >
      <span className="flex items-center gap-3">
        <ProductImage productId={result.id} name={result.name} categoryName={result.categoryName} imageKey={result.imageKey} swatch={result.swatch} texture={result.texture} colorWord={result.color} decorative />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium wrap-break-word text-ink">{result.name}</span>
          <span className="text-sm text-ink-muted">{productDetails(result)}</span>
        </span>
      </span>
      <span className="text-ink">{carriedText(result.carriedIn, storeCount, regionName)}</span>
    </button>
  );
}
