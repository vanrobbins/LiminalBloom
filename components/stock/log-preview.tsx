// Step 4 of the weekly stock log: what will be saved and what was left out (spec §4.1 step 4). The totals line is
// the one to read; the table of matched rows is for a desktop dialog, the skip list is on every screen.

"use client";

import type { CatalogProduct, MatchResult } from "@/lib/stock/match";

const SHOWN = 100;

type LogPreviewProps = { match: MatchResult; catalog: readonly CatalogProduct[]; replaces: string | null; showTable: boolean };

export function LogPreview({ match, catalog, replaces, showTable }: LogPreviewProps) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const nameOf = (productId: string, sizeId: string | null) => {
    const product = byId.get(productId);
    const sku = sizeId ? product?.sizes.find((s) => s.id === sizeId)?.sku : null;
    return `${product?.name ?? "Product"}${sku ? ` (${sku})` : ""}`;
  };
  return (
    <div className="flex flex-col gap-4">
      <p data-log-totals className="font-semibold text-ink">
        {match.totalsText}
      </p>
      {replaces ? <p className="text-sm text-ink-muted">{replaces}</p> : null}
      {match.lines.length === 0 ? <p className="text-danger">No rows matched a product this store carries. Go back and check the columns.</p> : null}
      {showTable && match.lines.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-line-subtle">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Rows that will be saved</caption>
            <thead className="bg-surface text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Product</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">On hand</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Sold</th>
              </tr>
            </thead>
            <tbody>
              {match.lines.slice(0, SHOWN).map((line) => (
                <tr key={`${line.productId}|${line.sizeId ?? ""}`} className="border-t border-line-subtle">
                  <td className="px-3 py-2 text-ink">{nameOf(line.productId, line.sizeId)}</td>
                  <td className="px-3 py-2 text-right text-ink tabular-nums">{line.onHand ?? "–"}</td>
                  <td className="px-3 py-2 text-right text-ink tabular-nums">{line.sold ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {match.lines.length > SHOWN ? <p className="px-3 py-2 text-sm text-ink-muted">and {(match.lines.length - SHOWN).toLocaleString("en-US")} more</p> : null}
        </div>
      ) : null}
      {match.replaced.length > 0 ? (
        <p className="text-sm text-ink-muted">
          {match.replaced.length === 1 ? "1 product appears twice" : `${match.replaced.length} products appear twice`}: the last row is used.
        </p>
      ) : null}
      {match.skipped.length > 0 ? (
        <section aria-label="Rows left out" className="flex flex-col gap-1">
          <h3 className="font-semibold text-ink">Left out</h3>
          <ul data-skip-list className="flex flex-col gap-1 text-sm text-ink-muted">
            {match.skipped.slice(0, SHOWN).map((s) => (
              <li key={s.row}>
                Row {s.row}: {s.reason}
              </li>
            ))}
          </ul>
          {match.skipped.length > SHOWN ? <p className="text-sm text-ink-muted">and {(match.skipped.length - SHOWN).toLocaleString("en-US")} more</p> : null}
        </section>
      ) : null}
    </div>
  );
}
