// Products (§3.2, Week 6.5 spec §2.2): one screen to find a product in
// seconds and manage the catalog. Type, see where it is, open it; the rest
// load as the end of the list scrolls into view, or with Load more.

"use client";

import { useEffect, useRef, useState } from "react";

import { ProductsActions } from "@/components/products/products-actions";
import { PageHeader } from "@/components/shell/page-header";
import { carryAllShown } from "@/app/(app)/products/carry-actions";
import { Button } from "@/components/ui/button";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { can, type Holder } from "@/lib/access/can";
import type { Layout } from "@/lib/layout/types";
import type { SearchResult } from "@/lib/products/queries";
import type { SearchInput } from "@/lib/products/schemas";
import { MAX_OFFSET } from "@/lib/products/schemas";
import { hasFilters, resultCount } from "@/lib/products/search-params";
import { withoutParam } from "@/lib/url-params";

import { viewOf } from "./colorway-view";
import { LocationSheet } from "./location-sheet";
import { SearchField } from "./search-field";
import { SearchFilters } from "./search-filters";
import { SearchResults } from "./search-results";
import type { StoreCatalog } from "./store-catalog";
import { useAutoLoad } from "./use-auto-load";
import { useSearch } from "./use-search";

type SearchScreenProps = {
  initial: SearchInput;
  initialResults: SearchResult[];
  categories: { id: string; name: string }[];
  colors: string[];
  /** The distinct brands of the carried products; the Brand filter shows with two or more. */
  brands?: string[];
  /** A company store: its company, and the colors and brands of the whole catalog (the facets under "Whole catalog"). Absent for a standalone store. */
  catalog?: (StoreCatalog & { colors: string[]; brands: string[] }) | null;
  layout: Layout;
  /** Whose switches decide which controls show; the server checks them again. */
  member: Holder;
  initialTotal?: number;
  /** The store has no products at all (not just none matching). */
  isCatalogEmpty?: boolean;
  /** From /products?open=: starts with this result's sheet or panel open (the palette's Product result). */
  initialOpenId?: string;
};

const DESKTOP_QUERY = "(min-width: 1024px)";

export function SearchScreen({ initial, initialResults, categories, colors, brands = [], catalog = null, layout, member, initialTotal = initialResults.length, isCatalogEmpty = false, initialOpenId }: SearchScreenProps) {
  const { input, results, total, isPending, isOffline, isLoadingMore, moreFailed, update, refresh, showMore, patchProduct, removeProduct } = useSearch(initial, initialResults, initialTotal);
  const isPhone = useMediaQuery(PHONE_QUERY);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  // The palette's Product result names one colorway; a style's card is found by it and opens on it (0.7.4).
  const entry = initialOpenId ? initialResults.find((r) => r.id === initialOpenId || r.colorways?.some((c) => c.id === initialOpenId)) : undefined;
  const [openId, setOpenId] = useState<string | null>(entry?.id ?? null);
  // The colorway each style's card shows, by the card's id; a card absent here shows its own (the first, or the matched one).
  const [picked, setPicked] = useState<Record<string, string>>(entry && initialOpenId && entry.id !== initialOpenId ? { [entry.id]: initialOpenId } : {});
  const pendingFocus = useRef<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const [announcement, setAnnouncement] = useState("");
  // Past the offset cap the server would refuse the next page.
  const canShowMore = results.length < total && results.length <= MAX_OFFSET;

  // Straight to typing on a touch screen: the 10-second find starts here (§1.5).
  // With a keyboard, the first Tab belongs to the skip link.
  useEffect(() => {
    if (initial.q === "" && window.matchMedia("(pointer: coarse)").matches) searchBox.current?.focus();
    // Once, on opening: typing changes the query, not the initial one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A search's answer (or its failure) is announced once it lands, as the count line used to
  // do by itself; a page appended by auto-load changes the count line but says nothing.
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !isPending) setAnnouncement(isOffline ? "You're offline. These are the last results." : resultCount(results.length, total));
    wasPending.current = isPending;
    // Only a search settling is news; the counts it settles on are read as it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending]);

  // After Load more, focus goes to the first new card: now if it has rendered,
  // else as soon as it does. Auto-load leaves focus alone: it fires while scrolling.
  const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-result-id="${id}"]`);
  useEffect(() => {
    if (!pendingFocus.current) return;
    cardOf(pendingFocus.current)?.focus();
    pendingFocus.current = null;
  }, [results]);

  // `byButton`: the worded Load more. It moves focus and announces; auto-load, which fires
  // while scrolling, stays silent (a failure still shows its own alert).
  async function more(byButton: boolean) {
    const grown = await showMore();
    if (!grown || !byButton) return;
    const card = cardOf(grown.firstId);
    if (card) card.focus();
    else pendingFocus.current = grown.firstId;
    setAnnouncement(`Showing ${grown.shown.toLocaleString("en-US")} of ${grown.total.toLocaleString("en-US")}`);
  }
  const end = useAutoLoad(canShowMore && !isLoadingMore && !isPending && !moreFailed, () => void more(false));
  const card = results.find((r) => r.id === openId) ?? null;
  const open = card ? viewOf(card, picked[card.id]) : null;
  // A newer search left the open product out: forget it, so it can't reopen
  // by itself when a later search brings it back.
  if (openId !== null && card === null) setOpenId(null);
  // A style with other colorways stays (its card is read again); a lone product leaves the list.
  const deleted = (id: string) => (results.some((r) => r.colorways?.some((c) => c.id === id)) ? refresh() : removeProduct(id));
  const clear = () => update({ categoryIds: [], colors: [], brands: [], statuses: [], places: [] });
  const canEdit = can(member, "products.edit");
  // Whole catalog lists what the store doesn't carry too: its colors and brands are the catalog's.
  const isWhole = catalog !== null && input.wholeCatalog;
  const uncarried = results.filter((r) => r.carried === false);
  const [carryAllNotice, setCarryAllNotice] = useState<string | null>(null);
  const [isCarryingAll, setIsCarryingAll] = useState(false);

  // "Carry all shown": the uncarried products on screen, in one statement (the server refuses past its cap and says so).
  async function carryAllUncarried() {
    setIsCarryingAll(true);
    setCarryAllNotice(null);
    try {
      const result = await carryAllShown(uncarried.map((r) => r.id));
      if (result.status === "saved") refresh();
      else setCarryAllNotice(result.status === "too-many" ? result.message : result.status === "forbidden" ? "Your role can't choose what this store carries." : "Some of those products are no longer in the catalog.");
    } catch {
      setCarryAllNotice("Couldn't carry them. Check your connection and try again.");
    } finally {
      setIsCarryingAll(false);
    }
  }

  // The address no longer names an open product (it did only for the palette's entry link).
  function dropOpenParam() {
    const clean = withoutParam(window.location.pathname + window.location.search + window.location.hash, "open", "n");
    if (clean !== null) window.history.replaceState(null, "", clean);
  }

  function openCard(id: string) {
    setOpenId(id);
    dropOpenParam();
  }

  function close() {
    setOpenId(null);
    dropOpenParam();
    // The phone's sheet is a dialog and gives focus back itself; the side panel
    // is not, so focus goes back to the card it came from.
    if (!isPhone && openId) document.querySelector<HTMLElement>(`[data-result-id="${openId}"]`)?.focus();
  }

  return (
    // The panel narrows on tablets so the results keep room for whole words.
    <div className={`mx-auto grid w-full gap-6 ${open ? "max-w-6xl md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" : "max-w-2xl lg:max-w-5xl"}`}>
      <div className="min-w-0">
        <PageHeader title="Products" actions={<ProductsActions member={member} canEditDefinitions={catalog === null || catalog.canEditCatalog} isCompanyStore={catalog !== null} />} />
        <form role="search" onSubmit={(event) => event.preventDefault()}>
          <SearchFilters input={input} categories={categories} colors={isWhole ? catalog.colors : colors} brands={isWhole ? catalog.brands : brands} hasCatalogChoice={catalog !== null} onChange={update}>
            <SearchField value={input.q} onChange={(event) => update({ q: event.target.value })} ref={searchBox} />
          </SearchFilters>
        </form>
        <p className="mt-4 min-h-6 text-sm text-ink-muted">
          {isOffline ? "You're offline. These are the last results." : isPending ? "Searching…" : resultCount(results.length, total)}
        </p>
        {isWhole && canEdit && uncarried.length > 0 ? (
          <div className="mt-4 flex flex-col items-start gap-2">
            <Button variant="secondary" onClick={() => void carryAllUncarried()} loading={isCarryingAll} loadingText="Carrying…">
              Carry all shown
            </Button>
            {carryAllNotice ? (
              <p role="alert" className="text-sm text-danger">
                {carryAllNotice}
              </p>
            ) : null}
          </div>
        ) : null}
        <SearchResults
          results={results}
          openId={card?.id ?? null}
          picked={picked}
          onPick={(cardId, colorwayId) => setPicked((p) => ({ ...p, [cardId]: colorwayId }))}
          query={input.q}
          hasFilters={hasFilters(input)}
          onOpen={openCard}
          onClear={clear}
          // A company store's definitions are the company's: only its catalog editors get Edit and Delete on a card.
          onDeleted={isDesktop && canEdit && (catalog === null || catalog.canEditCatalog) ? deleted : undefined}
          isCatalogEmpty={isCatalogEmpty && results.length === 0 && total === 0 && !input.wholeCatalog}
          canEdit={canEdit}
          onCarried={catalog !== null && canEdit ? refresh : undefined}
          onChooseFromCatalog={catalog !== null ? () => update({ wholeCatalog: true }) : undefined}
          isCompanyStore={catalog !== null}
        />
        {canShowMore ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <div ref={end} aria-hidden="true" />
            <Button variant="secondary" onClick={() => void more(true)} disabled={isPending} loading={isLoadingMore} loadingText="Loading more…">
              Load more
            </Button>
            {moreFailed ? (
              <p role="alert" className="text-sm text-danger">
                Couldn&apos;t load more. Try again.
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </div>
      <LocationSheet
        result={open}
        layout={layout}
        member={member}
        onClose={close}
        onChanged={patchProduct}
        catalog={catalog}
        onCarryChanged={refresh}
        onPickColorway={card ? (colorwayId) => setPicked((p) => ({ ...p, [card.id]: colorwayId })) : undefined}
      />
    </div>
  );
}
