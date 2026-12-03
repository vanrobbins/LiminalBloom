// A search result (Part 2 spec §6): Search is for finding, so where the
// product goes comes first and large, in words; then hung or folded, the exact
// feet and levels, and how many other places it has. Small photo, name and
// status above it. The card opens the location sheet. Gold marks the open one
// as a ring, so the status badge never sits on gold (§5.5).
//
// A style (0.7.4) is one card: `result` is the colorway shown and its dots, which sit beside the
// button (never inside it), switch that colorway in place.

import { ColorwayDots } from "@/components/products/colorway-dots";
import { ProductImage } from "@/components/products/product-image";
import { StatusBadge } from "@/components/ui/status-badge";
import { PRESENTATION_LABEL } from "@/lib/products/footprint";
import { productDetails } from "@/lib/products/display";
import type { SearchResult } from "@/lib/products/queries";
import { onHandText } from "@/lib/products/stock-text";

type SearchCardProps = {
  result: SearchResult;
  isOpen: boolean;
  onOpen: (productId: string) => void;
  /** Room in the top-right corner for the ⋯ menu beside it (1024 px and up). */
  hasMenu?: boolean;
  /** A style's card: the style's own result id (the card's key); `result` is the colorway shown. */
  cardId?: string;
  onPick?: (colorwayId: string) => void;
};

export function SearchCard({ result, isOpen, onOpen, hasMenu = false, cardId = result.id, onPick }: SearchCardProps) {
  // A catalog product this store does not carry (Whole catalog): muted, with no status or place.
  const isCarried = result.carried !== false;
  const [first, ...rest] = result.locations;
  const how = first ? [PRESENTATION_LABEL[first.presentation], first.detail, rest.length > 0 ? `+${rest.length} more` : ""].filter(Boolean).join(" · ") : "";
  return (
    <div
      className={`flex h-full w-full flex-col rounded-lg border border-line-subtle ${isCarried ? "bg-raised" : "border-dashed bg-surface"} has-[[aria-current=true]]:border-ink has-[[aria-current=true]]:ring-2 has-[[aria-current=true]]:ring-brand`}
    >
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
            <span className={`font-medium wrap-break-word ${isCarried ? "text-ink" : "text-ink-muted"}`}>{result.name}</span>
            {/* Status under the name, not beside it, so the name keeps the width (UX audit U12). */}
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
              <span>{productDetails(result)}</span>
              {isCarried ? <StatusBadge status={result.status} /> : null}
              {isCarried && onHandText(result.stock) ? <span data-on-hand>{onHandText(result.stock)}</span> : null}
            </span>
          </span>
        </span>
        {!isCarried ? (
          <span className="text-ink-muted">Not carried here</span>
        ) : first ? (
          <span className="flex flex-col gap-0.5">
            <span className="text-lg leading-snug font-semibold text-ink wrap-break-word">{first.label}</span>
            <span className="text-sm text-ink-muted">{how}</span>
          </span>
        ) : (
          <span className="text-ink-muted">Not placed</span>
        )}
      </button>
      {result.colorways && onPick ? (
        <div className="px-2 pb-1">
          <ColorwayDots dots={result.colorways} selectedId={result.id} onSelect={onPick} label={`Colorways of ${result.name}`} />
        </div>
      ) : null}
    </div>
  );
}
