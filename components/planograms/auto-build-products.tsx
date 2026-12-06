// The product picks in the Auto-Build sheet (0.8.8 spec §4.2.3): chips with a Remove each, the library's own search (`pickerSearch`), and
// "Add what's on these faces". Duplicates are ignored; the 41st is refused in words. The sheet owns the list.

"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { pickerSearch } from "@/app/(app)/planograms/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_PRODUCTS } from "@/lib/planograms/auto-build/types";

/** A picked product as the chips and the proposal's tiles need it: no ids but its own. */
export type PickedProduct = { id: string; name: string; color?: string; styleNumber?: string | null };

export const TOO_MANY = `Pick up to ${MAX_PRODUCTS} products.`;
const chipName = (p: PickedProduct) => (p.color ? `${p.name} · ${p.color}` : p.name);

type Props = {
  picks: readonly PickedProduct[];
  onChange: (picks: PickedProduct[]) => void;
  /** Adds every distinct product on the picked faces of the base. */
  onAddFromFaces: () => void;
  error: string | null;
  setError: (message: string | null) => void;
};

export function AutoBuildProducts({ picks, onChange, onAddFromFaces, error, setError }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedProduct[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function search(text: string) {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    if (!text.trim()) return setResults([]);
    timer.current = setTimeout(() => {
      pickerSearch(text)
        .then((rows) => setResults(rows.map((r) => ({ id: r.id, name: r.name, color: r.color, styleNumber: r.styleNumber }))))
        .catch(() => setResults([]));
    }, 200);
  }

  function add(product: PickedProduct) {
    if (picks.some((p) => p.id === product.id)) return;
    if (picks.length >= MAX_PRODUCTS) return setError(TOO_MANY);
    setError(null);
    onChange([...picks, product]);
  }

  return (
    <section aria-label="Products" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink tabular-nums">{picks.length === 1 ? "1 product" : `${picks.length} products`}</h3>
        <Button variant="ghost" onClick={onAddFromFaces}>
          Add what&apos;s on these faces
        </Button>
      </div>
      {picks.length > 0 ? (
        <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {picks.map((p) => (
            <li key={p.id} className="flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-surface pl-3 text-sm text-ink">
              <span>{chipName(p)}</span>
              <Button variant="ghost" icon aria-label={`Remove ${p.name}`} onClick={() => onChange(picks.filter((o) => o.id !== p.id))}>
                <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Input label="Find products" type="search" value={query} onChange={(e) => search(e.target.value)} />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {results.length > 0 ? (
        <ul className="flex max-h-48 flex-col overflow-y-auto">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => add(r)} className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-line-subtle py-2 text-left text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
                <span>{chipName(r)}</span>
                <span className="text-sm text-ink-muted">{picks.some((p) => p.id === r.id) ? "Added" : "Add"}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
