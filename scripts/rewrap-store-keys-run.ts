// Moves every store_keys row (active and retired) from one master key to another (0.7.8 spec 6.1). Counts only in the result;
// no key, wrapped key or store id is printed. Idempotent: a row that already opens with the new key is skipped.

import { decrypt, encrypt } from "@/lib/crypto";

import { RewrapError } from "./rewrap-store-keys-args";

export type RewrapRow = { id: string; storeId: string; wrappedKey: string };
export type Plan = { kind: "skip" } | { kind: "rewrap"; wrappedKey: string } | { kind: "fail" };
export type Counts = { rewrapped: number; alreadyNew: number; failed: number };

const opens = (wrapped: string, key: Buffer, storeId: string): string | null => {
  try {
    return decrypt(wrapped, key, storeId);
  } catch {
    return null;
  }
};

/** What to do with one row: skip when the new key opens it, rewrap when the old key does, fail when neither. */
export function planRow(row: RewrapRow, from: Buffer, to: Buffer): Plan {
  if (opens(row.wrappedKey, to, row.storeId) !== null) return { kind: "skip" };
  const raw = opens(row.wrappedKey, from, row.storeId);
  return raw === null ? { kind: "fail" } : { kind: "rewrap", wrappedKey: encrypt(raw, to, row.storeId) };
}

export type CheckCounts = { total: number; openTo: number; openMaster: number | null; onlyFrom: number; neither: number };

// A failed query's own message lists its values (the wrapped keys): nothing of it is kept.
const failed = (): never => {
  throw new RewrapError("The database refused a query. Nothing from it is shown, because it can hold stored keys. Run again.");
};

/** Read-only: which keys open each row (`openMaster` counts the running MASTER_KEY, null when it is not set). Writes nothing. */
export async function checkStoreKeys(from: Buffer, to: Buffer, master: Buffer | null, only?: readonly string[]): Promise<CheckCounts> {
  const { inArray } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { storeKeys } = await import("@/db/schema");
  const rows = await db.select({ id: storeKeys.id, storeId: storeKeys.storeId, wrappedKey: storeKeys.wrappedKey }).from(storeKeys).where(only ? inArray(storeKeys.storeId, [...only]) : undefined).catch(failed);
  const counts: CheckCounts = { total: rows.length, openTo: 0, openMaster: master ? 0 : null, onlyFrom: 0, neither: 0 };
  for (const row of rows) {
    if (opens(row.wrappedKey, to, row.storeId) !== null) counts.openTo += 1;
    else if (opens(row.wrappedKey, from, row.storeId) !== null) counts.onlyFrom += 1;
    else counts.neither += 1;
    if (master && counts.openMaster !== null && opens(row.wrappedKey, master, row.storeId) !== null) counts.openMaster += 1;
  }
  return counts;
}

export const checkSummary = (c: CheckCounts) => `${c.total} keys: ${c.openTo} open with REWRAP_TO${c.openMaster === null ? "" : `, ${c.openMaster} with MASTER_KEY`}, ${c.onlyFrom} only with REWRAP_FROM, ${c.neither} with neither`;

/** Every row opens with the new key (and with the running MASTER_KEY, when it is set). */
export const checkPasses = (c: CheckCounts) => c.openTo === c.total && (c.openMaster === null || c.openMaster === c.total);

/** A write run has nothing to do when no row opens with REWRAP_FROM but some already open with REWRAP_TO: done before, or the pair is swapped. */
export const nothingToRewrap = (c: CheckCounts) => c.onlyFrom === 0 && c.openTo > 0;

/** `only` limits the run to some stores (tests); a real run passes nothing and sees every row. */
export async function rewrapStoreKeys(from: Buffer, to: Buffer, only?: readonly string[]): Promise<Counts> {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { storeKeys } = await import("@/db/schema");
  const rows = await db.select({ id: storeKeys.id, storeId: storeKeys.storeId, wrappedKey: storeKeys.wrappedKey }).from(storeKeys).where(only ? inArray(storeKeys.storeId, [...only]) : undefined).catch(failed);
  const counts: Counts = { rewrapped: 0, alreadyNew: 0, failed: 0 };
  for (const row of rows) {
    const plan = planRow(row, from, to);
    if (plan.kind === "skip") counts.alreadyNew += 1;
    else if (plan.kind === "fail") counts.failed += 1;
    else {
      // Compare-and-swap on the old wrapped value: a row changed meanwhile is not overwritten (it counts as failed, a rerun settles it).
      const done = await db.update(storeKeys).set({ wrappedKey: plan.wrappedKey }).where(and(eq(storeKeys.id, row.id), eq(storeKeys.wrappedKey, row.wrappedKey))).returning({ id: storeKeys.id }).catch(failed);
      if (done.length > 0) counts.rewrapped += 1;
      else counts.failed += 1;
    }
  }
  return counts;
}

export const summary = (c: Counts) => `rewrapped ${c.rewrapped}, already new ${c.alreadyNew}, failed ${c.failed}`;
