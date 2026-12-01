// The words for what a send reaches (0.7.4 spec §4.2, §5.5): the preview before sending and the result line after.
// Pure strings, so the dialog and the tests read the same text. "Stores", never "locations".

import { pluralize } from "./text";

/** Stores of the target in one volume group ("all" when the send is the same for every store): those that carry the product, and those that don't. */
/** `skipped` is the whole count; `skippedNames` lists only the first few. */
export type ReachGroup = { key: string; name: string; carry: number; skippedNames: string[]; skipped?: number };

export const skippedOf = (g: ReachGroup): number => g.skipped ?? g.skippedNames.length;

const n = (value: number) => value.toLocaleString("en-US");
const inTarget = (target: string | null) => (target ? ` in ${target}` : "");
const notCarry = (count: number, target: string | null) => `${pluralize(count, "store")}${inTarget(target)} ${count === 1 ? "doesn't" : "don't"} carry it.`;

/** What `target` shows after "in": nothing for one store or all stores. */
export const scopeOf = (kind: string, name: string): string | null => (kind === "store" || kind === "all" ? null : name);

/**
 * "12 to each of 6 stores (72 in all). 2 stores in High don't carry it." or, by volume,
 * "High: 12 × 3 stores · Low: 4 × 2 stores · 76 in all. 1 store in High doesn't carry it."
 * `perStore` is the number per store (summed over sizes) for each group key; a group with none sends nothing and isn't counted.
 */
export function reachText(groups: ReachGroup[], perStore: Record<string, number>, byVolume: boolean, target: string | null): string {
  const sending = groups.filter((g) => (perStore[g.key] ?? 0) > 0);
  const reached = sending.reduce((sum, g) => sum + g.carry, 0);
  const skipped = sending.reduce((sum, g) => sum + skippedOf(g), 0);
  if (sending.length === 0) return "Enter a number to send.";
  if (reached === 0) return `No store${inTarget(target)} carries it. Assign it to them first.`;
  const units = sending.reduce((sum, g) => sum + g.carry * (perStore[g.key] ?? 0), 0);
  const miss = skipped > 0 ? ` ${notCarry(skipped, target)}` : "";
  if (!byVolume) {
    const each = perStore[sending[0].key];
    return reached === 1 ? `${n(each)} to 1 store.${miss}` : `${n(each)} to each of ${n(reached)} stores (${n(units)} in all).${miss}`;
  }
  const parts = sending.filter((g) => g.carry > 0).map((g) => `${g.name}: ${n(perStore[g.key])} × ${pluralize(g.carry, "store")}`);
  return `${parts.join(" · ")} · ${n(units)} in all.${miss}`;
}

export type SentResult = { reached: number; skipped: number; skippedNames: string[]; units: number; replayed: boolean };

/** "Sent 12 to each of 6 stores (72 in all). 2 stores in High don't carry it: Northgate, Elm St. Assign it to them first." */
export function sentText(result: SentResult, each: number | null, target: string | null): string {
  if (result.replayed) return `That send had already gone through: ${n(result.units)} to ${pluralize(result.reached, "store")}.`;
  const sent =
    each !== null && result.reached > 1
      ? `Sent ${n(each)} to each of ${n(result.reached)} stores (${n(result.units)} in all).`
      : `Sent ${n(result.units)} to ${pluralize(result.reached, "store")}.`;
  if (result.skipped === 0) return sent;
  const names = result.skippedNames.length > 0 ? `: ${result.skippedNames.join(", ")}` : "";
  return `${sent} ${notCarry(result.skipped, target).slice(0, -1)}${names}. Assign it to them first.`;
}

/** The sent-history line: "12 each to 6 stores · 72 in all" or "76 to 9 stores" (by volume). */
export function sentRowText(row: { quantityPerStore: number | null; storesReached: number; storesSkipped: number; units: number }): string {
  const reach = row.quantityPerStore !== null && row.storesReached > 1 ? `${n(row.quantityPerStore)} each to ${pluralize(row.storesReached, "store")} · ${n(row.units)} in all` : `${n(row.units)} to ${pluralize(row.storesReached, "store")}`;
  return row.storesSkipped > 0 ? `${reach} · ${pluralize(row.storesSkipped, "store")} didn't carry it` : reach;
}

/** "214 on hand · 61 sold last week · 9 stores · 2 without last week's log" (the last part only when some store is missing it). */
export function stockTotalsText(t: { onHand: number; sold: number; stores: number; withoutLastWeek: number }): string {
  const parts = [`${n(t.onHand)} on hand`, `${n(t.sold)} sold last week`, pluralize(t.stores, "store")];
  if (t.withoutLastWeek > 0) parts.push(`${n(t.withoutLastWeek)} without last week's log`);
  return parts.join(" · ");
}
