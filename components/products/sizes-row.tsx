// "Sizes: 30 · 32 · 34" (0.7.4 spec §12.3), with the stock per size once a log has set it: "30: 4 · 32: 0 · 34: 6".

import type { SizeRow } from "@/lib/products/colorways";

export function SizesRow({ sizes }: { sizes?: readonly Pick<SizeRow, "id" | "label" | "quantity">[] }) {
  if (!sizes || sizes.length === 0) return null;
  return (
    <p data-sizes-row className="text-ink">
      <span className="font-semibold">Sizes</span>{" "}
      <span className="text-ink-muted">{sizes.map((s) => (s.quantity === undefined || s.quantity === null ? s.label : `${s.label}: ${s.quantity.toLocaleString("en-US")}`)).join(" · ")}</span>
    </p>
  );
}
