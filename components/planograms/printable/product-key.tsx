// The product key under a printed face (0.7.6 spec §6.1): one row per placement, in reading order. The header row
// repeats on every page the table runs over (print.css in globals.css).

import type { KeyRow } from "@/lib/planograms/print";

export function ProductKey({ rows, label }: { rows: readonly KeyRow[]; label: string }) {
  if (rows.length === 0) return <p className="text-sm text-ink-muted">Nothing is placed here.</p>;
  return (
    <table data-print-key aria-label={label} className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-line text-ink-muted">
          <th className="py-1 pr-3 font-medium">Cell</th>
          <th className="py-1 pr-3 font-medium">Product</th>
          <th className="py-1 pr-3 font-medium">Style / colorway</th>
          <th className="py-1 pr-3 font-medium">Presentation</th>
          <th className="py-1 text-right font-medium">Pieces</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} data-key-row className="border-b border-line-subtle align-top">
            <td className="py-1 pr-3">
              {r.cell}
              {r.detail ? <span className="block text-xs text-ink-muted">{r.detail}</span> : null}
            </td>
            <td className="py-1 pr-3">
              {r.product}
              {r.adjusted ? <span className="text-ink-muted"> (Quick Adjust)</span> : null}
              {r.soldOut ? <span className="font-medium text-danger"> · Sold out</span> : null}
            </td>
            <td className="py-1 pr-3">{r.style}</td>
            <td className="py-1 pr-3">{r.presentation}</td>
            <td className="py-1 text-right tabular-nums">{r.pieces}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
