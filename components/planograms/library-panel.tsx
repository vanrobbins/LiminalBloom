// The products panel beside the builder's grid (0.7.8 spec §4.1), desktop only: search, the A–Z list grouped by
// style. A click arms a product (the next click on an open spot places it there), Enter or a double-click places
// it at the first open spot. Same search action and debounce as the Add dialog (add-product-dialog.tsx).
// `data-library` lets the page widen while it shows (page.tsx).

"use client";

import { PanelLeftClose } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";

import { pickerSearch } from "@/app/(app)/planograms/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProductFit } from "@/lib/planograms/types";
import { productDetails } from "@/lib/products/display";
import { groupByStyle } from "@/lib/products/group-by-style";

type LibraryPanelProps = {
  searchRef: React.Ref<HTMLInputElement>;
  armed: ProductFit | null;
  onArm: (product: ProductFit | null) => void;
  /** Enter or a double-click: the first open spot. */
  onPlace: (product: ProductFit) => void;
  onHide: () => void;
  /** Why the last place didn't happen. */
  error: string | null;
};

export function armedWords(product: ProductFit): string {
  return `Click an open spot for ${product.name} · Esc to cancel`;
}

export function LibraryPanel({ searchRef, armed, onArm, onPlace, onHide, error }: LibraryPanelProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductFit[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    pickerSearch("")
      .then((rows) => {
        if (live) setResults((shown) => (shown.length ? shown : rows));
      })
      .catch(() => {});
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function search(text: string) {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pickerSearch(text).then(setResults).catch(() => setResults([]));
    }, 200);
  }

  // Enter and Space reach a button as a click with no detail; a mouse's first click has 1, the second of a double 2.
  function onRow(product: ProductFit, detail: number) {
    if (detail === 0 || detail >= 2) return onPlace(product);
    onArm(armed?.id === product.id ? null : product);
  }

  return (
    <aside aria-label="Products" data-library className="flex min-h-0 flex-col gap-3 lg:sticky lg:top-4 lg:h-[calc(100dvh-2rem)] lg:self-start">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-ink">Products</h2>
        <Button variant="ghost" icon aria-label="Hide products" onClick={onHide}>
          <PanelLeftClose aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
      </div>
      <Input ref={searchRef} label="Find a product" type="search" value={query} onChange={(e) => search(e.target.value)} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {groupByStyle(results).map((p, i, list) => {
          const size = p.styleId ? list.filter((o) => o.styleId === p.styleId).length : 1;
          const isHead = size > 1 && (i === 0 || list[i - 1].styleId !== p.styleId);
          return (
            <Fragment key={p.id}>
              {isHead ? (
                <li className="pt-2 text-sm font-semibold text-ink">
                  {p.styleName} · {size} colorways
                </li>
              ) : null}
              <li>
                <button
                  type="button"
                  aria-pressed={armed?.id === p.id}
                  onClick={(e) => onRow(p, e.detail)}
                  className="group flex min-h-11 w-full flex-col items-start rounded border-b border-line-subtle px-2 py-2 text-left aria-pressed:border-transparent aria-pressed:bg-brand aria-pressed:text-on-brand"
                >
                  <span>{size > 1 && p.color ? `${p.name} · ${p.color}` : p.name}</span>
                  <span className="text-sm opacity-80 group-aria-pressed:opacity-100">{productDetails(p)}</span>
                </button>
              </li>
            </Fragment>
          );
        })}
      </ul>
      {/* Pinned under the list, outside its scroll, in space that is always reserved: a line inserted above would push the rows down between the two clicks of a double-click, and one inside the list can be scrolled out of sight. */}
      <div className="min-h-10 shrink-0">
        {armed ? (
          <p role="status" className="text-sm text-ink">
            {armedWords(armed)}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
