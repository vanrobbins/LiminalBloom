// Search results as location-first cards (Part 2 spec §6); the empty state
// says why nothing matched.

import { Button } from "@/components/ui/button";
import type { SearchResult } from "@/lib/products/queries";

import { CarryButton } from "./carry-button";
import { viewOf } from "./colorway-view";
import { SearchCard } from "./search-card";
import { SearchCardMenu } from "./search-card-menu";

type SearchResultsProps = {
  results: SearchResult[];
  /** The product whose location is open beside the list, if any. */
  openId?: string | null;
  query: string;
  hasFilters: boolean;
  onOpen: (productId: string) => void;
  onClear: () => void;
  /** Cards get a ⋯ menu (Edit, Delete); the screen passes this from 1024 px only. */
  onDeleted?: (productId: string) => void;
  /** The store has no products at all, so the empty state says how to start. */
  isCatalogEmpty?: boolean;
  /** Whether the person may add products; without it the empty state does not tell them to. */
  canEdit?: boolean;
  /** A company store: a card for a product it does not carry gets Carry, which calls this once the product is carried. Without it (no `products.edit`) there is no Carry. */
  onCarried?: () => void;
  /** A company store with nothing carried: the empty state's way into the whole catalog. */
  onChooseFromCatalog?: () => void;
  /** A company store: a card's Delete is the company's (refused while placed), and its dialog says so. */
  isCompanyStore?: boolean;
  /** The colorway each style's card is showing, by the card's id (0.7.4); a card absent here shows its own. */
  picked?: Record<string, string>;
  onPick?: (cardId: string, colorwayId: string) => void;
};

export function SearchResults({ results, openId = null, query, hasFilters, onOpen, onClear, onDeleted, isCatalogEmpty = false, canEdit = false, onCarried, onChooseFromCatalog, isCompanyStore = false, picked = {}, onPick }: SearchResultsProps) {
  if (results.length === 0 && isCatalogEmpty && onChooseFromCatalog) {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed border-line p-8 text-center">
        <p className="text-ink-muted">This store doesn&apos;t carry any products yet.</p>
        <Button onClick={onChooseFromCatalog}>Choose from the catalog</Button>
      </div>
    );
  }
  if (results.length === 0 && isCatalogEmpty) {
    return (
      <p className="mt-6 rounded-lg border border-dashed border-line p-8 text-center text-ink-muted">
        {canEdit ? "No products yet. Add the first one, or set up categories." : "No products yet."}
      </p>
    );
  }
  if (results.length === 0) {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed border-line p-8 text-center">
        <p className="text-ink">{query ? `No products match “${query}”.` : "No products match these filters."}</p>
        {hasFilters ? (
          <Button variant="secondary" onClick={onClear}>
            Clear filters
          </Button>
        ) : (
          <p className="text-sm text-ink-muted">Try fewer letters, or the style number.</p>
        )}
      </div>
    );
  }

  return (
    // Two columns follow this column's width, not the viewport's: an open panel
    // narrows it, and a card needs about 300 px for the name beside the badge.
    <div className="@container mt-4">
      <ul className="grid gap-3 @2xl:grid-cols-2">
        {results.map((base) => {
          const r = viewOf(base, picked[base.id]);
          const isCarried = r.carried !== false;
          const menu = isCarried ? onDeleted !== undefined : onCarried !== undefined;
          return (
            <li key={base.id} className="relative">
              <SearchCard result={r} cardId={base.id} isOpen={base.id === openId} onOpen={onOpen} hasMenu={menu} onPick={onPick ? (colorwayId) => onPick(base.id, colorwayId) : undefined} />
              {isCarried && onDeleted ? (
                <div className="absolute top-2 right-2">
                  <SearchCardMenu productId={r.id} version={r.version} name={r.name} onDeleted={onDeleted} inCompanyStore={isCompanyStore} />
                </div>
              ) : null}
              {!isCarried && onCarried ? (
                <div className="absolute top-2 right-2">
                  <CarryButton productId={r.id} name={r.name} onCarried={onCarried} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
