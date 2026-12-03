// A product in the company catalog's list (0.7.3 spec §4.2): photo, name, details, and how many stores carry it. Like a
// store's search card, it opens the product's sheet; unlike it there is no status or place, those are a store's.

import { ColorwayDots } from "@/components/products/colorway-dots";
import { ProductImage } from "@/components/products/product-image";
import type { CatalogRow } from "@/lib/catalog/queries";
import { productDetails } from "@/lib/products/display";

/** "Carried in 3 of 12 stores", or for a regional manager "Carried in 3 of 4 stores in North". */
export function carriedText(carriedIn: number, storeCount: number, regionName: string | null): string {
  return `Carried in ${carriedIn} of ${storeCount} ${storeCount === 1 ? "store" : "stores"}${regionName ? ` in ${regionName}` : ""}`;
}

type CatalogCardProps = {
  /** The colorway shown; `cardId` is the style's own row id (0.7.4). */
  result: CatalogRow;
  cardId?: string;
  onPick?: (colorwayId: string) => void;
  storeCount: number;
  regionName: string | null;
  isOpen: boolean;
  onOpen: (productId: string) => void;
  /** Room in the top-right corner for the ⋯ menu beside it. */
  hasMenu?: boolean;
};

export function CatalogCard({ result, cardId = result.id, onPick, storeCount, regionName, isOpen, onOpen, hasMenu = false }: CatalogCardProps) {
  return (
    <div className="flex h-full w-full flex-col rounded-lg border border-line-subtle bg-raised has-[[aria-current=true]]:border-ink has-[[aria-current=true]]:ring-2 has-[[aria-current=true]]:ring-brand">
      <button
        type="button"
        data-result-id={cardId}
        aria-current={isOpen ? "true" : undefined}
        onClick={() => onOpen(cardId)}
        className={`flex w-full flex-1 flex-col gap-3 rounded-lg ${hasMenu ? "pr-16" : ""} p-3 text-left motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`}
      >
        <span className="flex items-center gap-3">
          <ProductImage productId={result.id} name={result.name} categoryName={result.categoryName} imageKey={result.imageKey} swatch={result.swatch} texture={result.texture} colorWord={result.color} decorative />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-medium wrap-break-word text-ink">{result.name}</span>
            <span className="text-sm text-ink-muted">{productDetails(result)}</span>
            {result.colorways ? <span className="text-sm text-ink-muted tabular-nums">{result.colorways.length} colorways</span> : null}
          </span>
        </span>
        <span className="text-ink">{carriedText(result.carriedIn, storeCount, regionName)}</span>
      </button>
      {result.colorways && onPick ? (
        <div className="px-2 pb-1">
          <ColorwayDots dots={result.colorways} selectedId={result.id} onSelect={onPick} label={`Colorways of ${result.name}`} />
        </div>
      ) : null}
    </div>
  );
}
