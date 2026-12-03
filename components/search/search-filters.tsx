// Filters (§3.2 item 3): category, color, status and place, combined with the
// text, and the sort (Week 6.5 spec §2.2). One icon button beside the search field at every
// size (0.7.0.5 spec 3.4, U13); the menu opens out of it in place, no popover or sheet.

"use client";

import { SlidersHorizontal } from "lucide-react";
import { useId, useState } from "react";

import { InfoPopover } from "@/components/ui/info-popover";
import type { Term } from "@/lib/glossary";
import { Button } from "@/components/ui/button";
import { PRODUCT_STATUS } from "@/lib/product-status";
import { MAX_FILTER_CHOICES, PLACES, PRODUCT_STATUSES, SORTS, type Place, type SearchInput, type Sort } from "@/lib/products/schemas";
import { effectiveSort, isTextQuery, normalizeQuery } from "@/lib/products/search-params";

const PLACE_LABEL: Record<Place, string> = { floor: "On the floor", stockroom: "Stockroom", unplaced: "Not placed" };
const SORT_LABEL: Record<Sort, string> = { match: "Best match", name: "Name A–Z", updated: "Recently updated", added: "Newest added" };

type SearchFiltersProps = {
  /** The search field, which the Filters button sits beside. */
  children: React.ReactNode;
  input: SearchInput;
  categories: { id: string; name: string }[];
  colors: string[];
  /** The listed products' distinct brands; the Brand group shows only with two or more (also on /company/catalog). */
  brands?: string[];
  /** A company store: offers "Whole catalog", which also lists the products the store does not carry. */
  hasCatalogChoice?: boolean;
  /** The company catalog has no store status or places: its screen leaves those two groups out. */
  isCompanyCatalog?: boolean;
  onChange: (change: Partial<SearchInput>) => void;
};

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function Chip({ label, checked, disabled = false, type = "checkbox", name, onChange }: { label: string; checked: boolean; disabled?: boolean; type?: "checkbox" | "radio"; name?: string; onChange: () => void }) {
  return (
    <label className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm has-focus-visible:outline-2 has-focus-visible:outline-ink has-disabled:opacity-60 ${disabled ? "" : "cursor-pointer"} ${checked ? "border-ink bg-ink text-surface" : "border-line-strong bg-raised text-ink"}`}>
      <input type={type} name={name} className="sr-only" checked={checked} disabled={disabled} onChange={onChange} />
      {label}
    </label>
  );
}

// A search takes at most MAX_FILTER_CHOICES of each; past that, the rest wait.
const isFull = (chosen: readonly string[]) => chosen.length >= MAX_FILTER_CHOICES;

function Groups({ input, categories, colors, brands = [], hasCatalogChoice = false, isCompanyCatalog = false, onChange }: Omit<SearchFiltersProps, "children">) {
  const group = (legend: string, chips: React.ReactNode, limit?: string, term?: Term) => (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-ink">
        <span className="inline-flex items-center gap-1">
          {legend}
          {term ? <InfoPopover term={term} /> : null}
        </span>
      </legend>
      {limit ? <p className="text-sm text-ink-muted">{limit}</p> : null}
      <div className="flex flex-wrap gap-2">{chips}</div>
    </fieldset>
  );
  const limit = (chosen: readonly string[], noun: string) => (isFull(chosen) ? `Up to ${MAX_FILTER_CHOICES} ${noun} at once.` : undefined);
  // Best match needs words to match against.
  const sorts = isTextQuery(normalizeQuery(input.q)) ? SORTS : SORTS.filter((s) => s !== "match");
  const sort = effectiveSort(input);
  return (
    <div className="flex flex-col gap-4">
      {group("Sort", sorts.map((s) => <Chip key={s} type="radio" name="sort" label={SORT_LABEL[s]} checked={sort === s} onChange={() => onChange({ sort: s })} />))}
      {isCompanyCatalog ? null : group("Status", PRODUCT_STATUSES.map((s) => <Chip key={s} label={PRODUCT_STATUS[s].label} checked={input.statuses.includes(s)} onChange={() => onChange({ statuses: toggle(input.statuses, s) })} />), undefined, "status")}
      {isCompanyCatalog ? null : group("Where", PLACES.map((p) => <Chip key={p} label={PLACE_LABEL[p]} checked={input.places.includes(p)} onChange={() => onChange({ places: toggle(input.places, p) })} />), undefined, "notPlaced")}
      {hasCatalogChoice
        ? group("Catalog", <Chip label="Whole catalog" checked={input.wholeCatalog} onChange={() => onChange({ wholeCatalog: !input.wholeCatalog })} />)
        : null}
      {categories.length > 0
        ? group(
            "Category",
            categories.map((c) => {
              const checked = input.categoryIds.includes(c.id);
              return <Chip key={c.id} label={c.name} checked={checked} disabled={!checked && isFull(input.categoryIds)} onChange={() => onChange({ categoryIds: toggle(input.categoryIds, c.id) })} />;
            }),
            limit(input.categoryIds, "categories"),
          )
        : null}
      {brands.length >= 2
        ? group(
            "Brand",
            brands.map((b) => {
              const checked = input.brands.includes(b);
              return <Chip key={b} label={b} checked={checked} disabled={!checked && isFull(input.brands)} onChange={() => onChange({ brands: toggle(input.brands, b) })} />;
            }),
            limit(input.brands, "brands"),
          )
        : null}
      {colors.length > 0
        ? group(
            "Color",
            colors.map((c) => {
              const checked = input.colors.includes(c);
              return <Chip key={c} label={c} checked={checked} disabled={!checked && isFull(input.colors)} onChange={() => onChange({ colors: toggle(input.colors, c) })} />;
            }),
            limit(input.colors, "colors"),
          )
        : null}
    </div>
  );
}

export function SearchFilters({ children, ...props }: SearchFiltersProps) {
  const { input } = props;
  const count = input.categoryIds.length + input.colors.length + input.brands.length + input.statuses.length + input.places.length + (input.wholeCatalog ? 1 : 0);
  // Kept locally so unticking the last chip does not close the menu under the pointer.
  const [isOpen, setIsOpen] = useState(count > 0);
  const id = useId();

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        {/* Level with the field: the label above it is 20 px and the gap 4. */}
        <Button variant="secondary" icon aria-label="Filters" aria-expanded={isOpen} aria-controls={`${id}-menu`} aria-describedby={count > 0 ? `${id}-count` : undefined} className="relative mt-6 aria-expanded:border-ink" onClick={() => setIsOpen((now) => !now)}>
          <SlidersHorizontal aria-hidden="true" strokeWidth={1.75} className="size-5" />
          {count > 0 ? (
            <>
              <span aria-hidden="true" className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-ink text-xs font-medium tabular-nums text-surface">
                {count}
              </span>
              <span id={`${id}-count`} className="sr-only">
                {count === 1 ? "1 filter on" : `${count} filters on`}
              </span>
            </>
          ) : null}
        </Button>
      </div>
      {/* One grid row, 0fr to 1fr; inert while folded so its chips can't be tabbed to. The padding keeps focus rings from being clipped. */}
      <div id={`${id}-menu`} inert={!isOpen} className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-[190ms] motion-safe:ease-[var(--ease-enter)] ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="p-1 pt-3">
            <Groups {...props} />
          </div>
        </div>
      </div>
    </>
  );
}
