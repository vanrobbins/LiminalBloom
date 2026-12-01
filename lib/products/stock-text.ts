// What a product's stock reads as (0.7.4 spec §5.1, §12.4). Pure strings and the mismatch rule, so the sheet,
// the product page, the card and the tests share one set of words. "On hand", never "count" or "volume".

import type { ProductStatus } from "@/lib/product-status";

/** A colorway's stock for this store: `quantity` null is "No log yet". */
export type StockInfo = {
  quantity: number | null;
  /** What the newest current log said was sold (summed over sizes), or null when it had none. */
  sold: number | null;
  /** Stock a company sent today (store's day), 0 when none. */
  arrivedToday: number;
};

export type SizeStock = { label: string; quantity?: number | null };

const n = (value: number) => value.toLocaleString("en-US");

/** "On hand" for a card: "6 on hand", or null when no log has set it. */
export function onHandText(stock: StockInfo | undefined): string | null {
  return stock && stock.quantity !== null ? `${n(stock.quantity)} on hand` : null;
}

/** "6 on hand · sold 4 last week", "No log yet", "18 on hand · 12 arrived today", "14 on hand · 30: 4 · 32: 0". */
export function stockLine(stock: StockInfo | undefined, sizes?: readonly SizeStock[]): string {
  if (!stock || stock.quantity === null) return "No log yet";
  const parts = [`${n(stock.quantity)} on hand`];
  if (stock.sold !== null) parts.push(`sold ${n(stock.sold)} last week`);
  if (stock.arrivedToday > 0) parts.push(`${n(stock.arrivedToday)} arrived today`);
  for (const size of sizes ?? []) if (size.quantity !== undefined && size.quantity !== null) parts.push(`${size.label}: ${n(size.quantity)}`);
  return parts.join(" · ");
}

export type Mismatch = { text: string; fix: { label: string; status: Extract<ProductStatus, "in_stock" | "sold_out"> } };

/** The one-line hint when the number and the status disagree; it never changes anything by itself. */
export function mismatchOf(stock: StockInfo | undefined, status: ProductStatus): Mismatch | null {
  const quantity = stock?.quantity;
  if (quantity === null || quantity === undefined) return null;
  if (quantity === 0 && status === "in_stock") return { text: "0 on hand, but marked in stock", fix: { label: "Mark sold out", status: "sold_out" } };
  if (quantity > 0 && status === "sold_out") return { text: `${n(quantity)} on hand, but marked sold out`, fix: { label: "Back in stock", status: "in_stock" } };
  return null;
}
