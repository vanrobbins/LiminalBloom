// The search box's state (spec §7.2): debounced, newest answer wins, and a
// failed request keeps what is on screen rather than blanking it.

"use client";

import { useEffect, useRef, useState } from "react";

import { runSearch } from "@/app/(app)/products/search-actions";
import type { SearchResult } from "@/lib/products/queries";
import type { SearchInput } from "@/lib/products/schemas";
import { toSearchParams } from "@/lib/products/search-params";

export const DEBOUNCE_MS = 150;

type Searcher<R> = (raw: unknown) => Promise<{ results: R[]; total: number } | null>;

/** `searcher` is the store's search; /company/catalog passes its own, with its own kind of result. */
export function useSearch<R extends { id: string } = SearchResult>(
  initial: SearchInput,
  initialResults: NoInfer<R>[],
  initialTotal: number,
  searcher: Searcher<R> = runSearch as unknown as Searcher<R>,
) {
  const [input, setInput] = useState(initial);
  const [results, setResults] = useState(initialResults);
  const [total, setTotal] = useState(initialTotal);
  const [isPending, setIsPending] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // The last Load more failed: the screen says so beside its button and stops auto-loading.
  const [moreFailed, setMoreFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);
  // Load more's own ticket: a newer Load more drops an older one without touching a search.
  const moreTicket = useRef(0);
  // True from a keystroke until its search answers, debounce included; the state above
  // is for the screen, this is for showMore, which can't wait for a re-render.
  const searching = useRef(false);

  // A pending search must not fire after the screen is gone.
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function run(next: SearchInput) {
    const ticket = ++latest.current;
    searching.current = true;
    setIsPending(true);
    // A new search overtakes a Show more still on its way.
    setIsLoadingMore(false);
    setMoreFailed(false);
    try {
      const found = await searcher(next);
      if (ticket !== latest.current) return;
      if (found) {
        setResults(found.results);
        setTotal(found.total);
      }
      setIsOffline(false);
    } catch {
      if (ticket === latest.current) setIsOffline(true);
    } finally {
      if (ticket === latest.current) {
        searching.current = false;
        setIsPending(false);
      }
    }
  }

  /**
   * The next 30, appended (spec §2.2). Resolves to the first new card's id (for
   * focus) and the new counts, or null when nothing new came (overtaken,
   * refused, offline or empty; all but overtaken set `moreFailed`). Does nothing
   * while a search is pending: its list isn't the one this page would extend.
   */
  async function showMore(): Promise<{ firstId: string; shown: number; total: number } | null> {
    if (searching.current) return null;
    const search = latest.current;
    const ticket = ++moreTicket.current;
    const overtaken = () => search !== latest.current || ticket !== moreTicket.current;
    setIsLoadingMore(true);
    setMoreFailed(false);
    try {
      const found = await searcher({ ...input, offset: results.length });
      if (overtaken()) return null;
      if (!found) {
        setMoreFailed(true);
        return null;
      }
      const seen = new Set(results.map((r) => r.id));
      const fresh = found.results.filter((r) => !seen.has(r.id));
      // Against the latest list, in case a delete landed meanwhile.
      setResults((list) => [...list, ...fresh.filter((r) => !list.some((l) => l.id === r.id))]);
      // Past the end the window count comes back empty (0): the catalog has shrunk to
      // what we already show, so that is the total.
      const nextTotal = found.results.length > 0 || found.total > 0 ? found.total : results.length;
      setTotal(nextTotal);
      setIsOffline(false);
      // A page with nothing new (a delete shifted it) counts as a failure too, so auto-load can't loop on it,
      // unless the count says the list is complete: then Load more just goes away.
      if (!fresh[0]) {
        if (results.length < nextTotal) setMoreFailed(true);
        return null;
      }
      return { firstId: fresh[0].id, shown: results.length + fresh.length, total: nextTotal };
    } catch {
      if (!overtaken()) {
        setIsOffline(true);
        setMoreFailed(true);
      }
      return null;
    } finally {
      if (!overtaken()) setIsLoadingMore(false);
    }
  }

  function update(change: Partial<SearchInput>) {
    // A changed query, filter or sort starts again from the first 30.
    const next = { ...input, ...change, offset: 0 };
    setInput(next);
    // Pending from the keystroke, not from the request: until it answers, the list
    // on screen is the old one, so nothing may be loaded onto it. Overtakes what's in flight.
    latest.current++;
    searching.current = true;
    setIsPending(true);
    // The native History API keeps Next's router in step without a server round trip.
    const query = toSearchParams(next).toString();
    try {
      window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
    } catch {
      // A refused URL write must not strand the search that is already marked pending.
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(next), DEBOUNCE_MS);
  }

  /** Reads the list again now, with the same input: after Carry or Stop carrying changed what it holds. */
  function refresh() {
    if (timer.current) clearTimeout(timer.current);
    void run(input);
  }

  // Merges by id into the latest list, so an Undo that lands after the sheet
  // closed still updates the row.
  function patchProduct(product: Partial<R> & { id: string }) {
    // A style's card also holds each colorway's own copy (0.7.4); the patch reaches that one too, and never carries a stale list.
    const { colorways: stale, ...fields } = product as Partial<R> & { id: string; colorways?: unknown };
    void stale;
    setResults((list) =>
      list.map((r) => {
        const own = (r.id === product.id ? { ...r, ...fields } : r) as R;
        const dots = (r as { colorways?: { id: string }[] }).colorways;
        return dots?.some((c) => c.id === product.id) ? ({ ...own, colorways: dots.map((c) => (c.id === product.id ? { ...c, ...fields } : c)) } as R) : own;
      }),
    );
  }

  /** Drops a deleted product from the list and the count. */
  function removeProduct(productId: string) {
    setResults((list) => list.filter((r) => r.id !== productId));
    setTotal((count) => Math.max(0, count - 1));
  }

  return { input, results, total, isPending, isOffline, isLoadingMore, moreFailed, update, refresh, showMore, patchProduct, removeProduct };
}
