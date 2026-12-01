// "Sizes: 30 · 32 · 34" (0.7.4 spec §12.3), labels only; the stock per size joins it with the weekly log.

import type { SizeRow } from "@/lib/products/colorways";

export function SizesRow({ sizes }: { sizes?: readonly Pick<SizeRow, "id" | "label">[] }) {
  if (!sizes || sizes.length === 0) return null;
  return (
    <p data-sizes-row className="text-ink">
      <span className="font-semibold">Sizes</span> <span className="text-ink-muted">{sizes.map((s) => s.label).join(" · ")}</span>
    </p>
  );
}
