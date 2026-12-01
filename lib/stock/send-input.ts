// What the browser sends to send stock (0.7.4 spec §4.2, §12.4). Shape only: the product, sizes, volume groups and
// target are checked against the company in lib/stock/send.ts. Every number is 1-9999 per store; in "by volume" a
// blank or 0 sends that group nothing.

import { z } from "zod";

import { CLIMATES } from "@/lib/companies/groups-sql";

const each = z.int().min(1).max(9999);
const some = z.int().min(0).max(9999);
const groupKey = z.string().regex(/^(none|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
const sizeNumbers = z.record(z.uuid(), some).refine((r) => Object.keys(r).length <= 60);

export const sendTarget = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("store"), storeId: z.string().min(1).max(100) }),
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("region"), regionId: z.uuid() }),
  z.object({ kind: z.literal("volume"), volumeGroupId: z.uuid() }),
  z.object({ kind: z.literal("climate"), climate: z.enum(CLIMATES) }),
]);

/** One number for every store, or one per volume group; with sizes, one number per size (or per group and size). */
export const sendAmounts = z.union([
  z.object({ mode: z.literal("same"), each }),
  z.object({ mode: z.literal("same"), sizes: sizeNumbers }),
  z.object({ mode: z.literal("volume"), groups: z.record(groupKey, some).refine((r) => Object.keys(r).length <= 13) }),
  z.object({ mode: z.literal("volume"), groupSizes: z.record(groupKey, sizeNumbers).refine((r) => Object.keys(r).length <= 13) }),
]);

export const sendInput = z.object({ productId: z.uuid(), target: sendTarget, amounts: sendAmounts, requestId: z.uuid() });

export type SendTarget = z.infer<typeof sendTarget>;
export type SendAmounts = z.infer<typeof sendAmounts>;
export type SendInput = z.infer<typeof sendInput>;

/** One number to move: for stores in `groupKey` ("all" when the same for every store), of one size (null: no sizes). */
export type Want = { gkey: string; sizeId: string | null; qty: number };

/** The numbers as rows, zeros and blanks left out. */
export function wantsOf(amounts: SendAmounts): Want[] {
  if ("each" in amounts) return [{ gkey: "all", sizeId: null, qty: amounts.each }];
  const rows: Want[] = [];
  if ("sizes" in amounts) for (const [sizeId, qty] of Object.entries(amounts.sizes)) rows.push({ gkey: "all", sizeId, qty });
  else if ("groups" in amounts) for (const [gkey, qty] of Object.entries(amounts.groups)) rows.push({ gkey: gkey.toLowerCase(), sizeId: null, qty });
  else for (const [gkey, sizes] of Object.entries(amounts.groupSizes)) for (const [sizeId, qty] of Object.entries(sizes)) rows.push({ gkey: gkey.toLowerCase(), sizeId, qty });
  return rows.filter((w) => w.qty > 0);
}

/** What the allocation header keeps: `quantity_per_store` for one plain number, else `by_volume` (a same-for-all send with sizes is kept under "all"). */
export function headerAmounts(amounts: SendAmounts): { quantityPerStore: number | null; byVolume: Record<string, unknown> | null } {
  if ("each" in amounts) return { quantityPerStore: amounts.each, byVolume: null };
  if ("sizes" in amounts) return { quantityPerStore: null, byVolume: { all: nonZero(amounts.sizes) } };
  if ("groups" in amounts) return { quantityPerStore: null, byVolume: Object.fromEntries(Object.entries(amounts.groups).map(([k, v]) => [k.toLowerCase(), v])) };
  return { quantityPerStore: null, byVolume: Object.fromEntries(Object.entries(amounts.groupSizes).map(([k, v]) => [k.toLowerCase(), nonZero(v)])) };
}

const nonZero = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([, n]) => n > 0));
