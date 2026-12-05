// /company/catalog (0.7.3 spec §4.2): the company's whole catalog, searched and filtered as /products is, each product
// with how many stores carry it. `company.catalog` adds, edits and deletes; `company.assign` assigns, one product from
// its sheet or all those shown. Without them it only reads. The pieces are the store screen's own where they fit
// (search field, filters, list paging, product image, the delete and force delete dialogs).

"use client";

import { Ellipsis, FileUp, Plus, Tags } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { searchCatalogAction } from "@/app/(app)/company/catalog/read-actions";
import { PageHeader } from "@/components/shell/page-header";
import { SearchField } from "@/components/search/search-field";
import { SearchFilters } from "@/components/search/search-filters";
import { SearchCardMenu } from "@/components/search/search-card-menu";
import { useAutoLoad } from "@/components/search/use-auto-load";
import { useSearch } from "@/components/search/use-search";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CatalogRow } from "@/lib/catalog/queries";
import { MAX_OFFSET, type SearchInput } from "@/lib/products/schemas";
import { hasFilters, resultCount } from "@/lib/products/search-params";

import type { SendOptions } from "@/components/company/send-target-select";

import { BulkAssign } from "./bulk-assign";
import { CatalogCard } from "./catalog-card";
import { catalogViewOf } from "./catalog-view";
import { CatalogSheet } from "./catalog-sheet";
import { CompanyCatalogScope } from "./company-scope";
import type { AssignOptions } from "./group-select";

type CatalogScreenProps = {
  initial: SearchInput;
  initialResults: CatalogRow[];
  initialTotal: number;
  /** The stores the counts are out of: the company's, or a regional manager's region's. */
  storeCount: number;
  /** A regional manager's region: the counts and their words are out of it. */
  regionName: string | null;
  categories: { id: string; name: string }[];
  colors: string[];
  brands: string[];
  /** `company.catalog`. */
  canEdit: boolean;
  /** Null without `company.assign`. */
  assign: AssignOptions | null;
  /** Null without `company.stock`: no Stock section on the sheet. */
  stock?: SendOptions | null;
  /** The company has no products at all (not just none matching). */
  isCatalogEmpty: boolean;
};

const DESKTOP_QUERY = "(min-width: 1024px)";

function CatalogActions() {
  return (
    <div className="flex items-center gap-2">
      <div className="hidden md:block">
        <Button variant="secondary" icon asChild>
          <Link href="/company/catalog/categories" aria-label="Categories">
            <Tags aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Link>
        </Button>
      </div>
      <div className="hidden md:block">
        <Button variant="secondary" icon asChild>
          <Link href="/company/catalog/import" aria-label="Import products">
            <FileUp aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Link>
        </Button>
      </div>
      <Button icon asChild>
        <Link href="/company/catalog/new" aria-label="Add product">
          <Plus aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Link>
      </Button>
      <div className="md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" icon aria-label="More catalog actions">
              <Ellipsis aria-hidden="true" strokeWidth={1.75} className="size-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/company/catalog/categories">Categories</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/company/catalog/import">Import products</Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function CatalogScreen({ initial, initialResults, initialTotal, storeCount, regionName, categories, colors, brands, canEdit, assign, stock = null, isCatalogEmpty }: CatalogScreenProps) {
  // The list's counts come with each answer, so a regional manager's and the company's stay the server's to say.
  const [stores, setStores] = useState(storeCount);
  const searcher = async (raw: unknown) => {
    const found = await searchCatalogAction(raw);
    if (found) setStores(found.storeCount);
    return found;
  };
  const { input, results, total, isPending, isOffline, isLoadingMore, moreFailed, update, refresh, showMore, removeProduct } = useSearch<CatalogRow>(initial, initialResults, initialTotal, searcher);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [openId, setOpenId] = useState<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const canShowMore = results.length < total && results.length <= MAX_OFFSET;
  // The colorway each style's card shows, by the card's id (0.7.4); a card absent here shows its own.
  const [picked, setPicked] = useState<Record<string, string>>({});
  const card = results.find((r) => r.id === openId) ?? null;
  const open = card ? catalogViewOf(card, picked[card.id]) : null;
  if (openId !== null && card === null) setOpenId(null);
  const pick = (cardId: string, colorwayId: string) => setPicked((p) => ({ ...p, [cardId]: colorwayId }));
  // A style with other colorways stays (its list is read again); a lone product leaves it.
  const deleted = (id: string) => (results.some((r) => r.colorways?.some((c) => c.id === id)) ? refresh() : removeProduct(id));

  // Straight to typing on a touch screen, as /products does.
  useEffect(() => {
    if (initial.q === "" && window.matchMedia("(pointer: coarse)").matches) searchBox.current?.focus();
    // Once, on opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const end = useAutoLoad(canShowMore && !isLoadingMore && !isPending && !moreFailed, () => void showMore());
  const clear = () => update({ categoryIds: [], colors: [], brands: [] });
  const filtered = hasFilters(input);

  function close() {
    setOpenId(null);
    // The side panel is not a dialog: focus goes back to the card it came from.
    if (!isPhone && openId) document.querySelector<HTMLElement>(`[data-result-id="${openId}"]`)?.focus();
  }

  return (
    <CompanyCatalogScope>
      <div className={`mx-auto grid w-full gap-6 ${open ? "max-w-6xl md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" : "max-w-2xl lg:max-w-5xl"}`}>
        <div className="min-w-0">
          <PageHeader title="Catalog" back={{ href: "/company", label: "Company" }} actions={canEdit ? <CatalogActions /> : undefined} />
          <form role="search" onSubmit={(event) => event.preventDefault()}>
            <SearchFilters input={input} categories={categories} colors={colors} brands={brands} isCompanyCatalog onChange={update}>
              <SearchField value={input.q} onChange={(event) => update({ q: event.target.value })} ref={searchBox} />
            </SearchFilters>
          </form>
          <p className="mt-4 min-h-6 text-sm text-ink-muted">{isOffline ? "You're offline. These are the last results." : isPending ? "Searching…" : resultCount(results.length, total)}</p>
          {assign && total > 0 ? (
            <div className="mt-4 flex flex-col items-start gap-2">
              <BulkAssign input={input} total={total} options={assign} onAssigned={refresh} />
            </div>
          ) : null}
          {results.length === 0 ? (
            isCatalogEmpty && !filtered && input.q === "" ? (
              <p className="mt-6 rounded-lg border border-dashed border-line p-8 text-center text-ink-muted">
                {canEdit ? "No products yet. Add the first one, or set up categories." : "No products yet."}
              </p>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed border-line p-8 text-center">
                <p className="text-ink">{input.q ? `No products match “${input.q}”.` : "No products match these filters."}</p>
                {filtered ? (
                  <Button variant="secondary" onClick={clear}>
                    Clear filters
                  </Button>
                ) : (
                  <p className="text-sm text-ink-muted">Try fewer letters, or the style number.</p>
                )}
              </div>
            )
          ) : (
            <div className="@container mt-4">
              <ul className="grid gap-3 @2xl:grid-cols-2">
                {results.map((base) => {
                  const hasMenu = isDesktop && canEdit;
                  const r = catalogViewOf(base, picked[base.id]);
                  return (
                    <li key={base.id} className="relative">
                      <CatalogCard result={r} cardId={base.id} onPick={(colorwayId) => pick(base.id, colorwayId)} storeCount={stores} regionName={regionName} isOpen={base.id === openId} onOpen={setOpenId} hasMenu={hasMenu} />
                      {hasMenu ? (
                        <div className="absolute top-2 right-2">
                          <SearchCardMenu productId={r.id} version={r.version} name={r.name} onDeleted={deleted} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {canShowMore ? (
            <div className="mt-4 flex flex-col items-center gap-2">
              <div ref={end} aria-hidden="true" />
              <Button variant="secondary" onClick={() => void showMore()} disabled={isPending} loading={isLoadingMore} loadingText="Loading more…">
                Load more
              </Button>
              {moreFailed ? (
                <p role="alert" className="text-sm text-danger">
                  Couldn&apos;t load more. Try again.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <CatalogSheet
          result={open}
          storeCount={stores}
          regionName={regionName}
          canEdit={canEdit}
          assign={assign}
          stock={stock}
          onClose={close}
          onAssignChanged={refresh}
          onDeleted={deleted}
          onPickColorway={card ? (colorwayId) => pick(card.id, colorwayId) : undefined}
        />
      </div>
    </CompanyCatalogScope>
  );
}
