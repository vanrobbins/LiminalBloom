// Moves every store_keys row (active and retired) from one master key to another (0.7.8 spec 6.1). Counts only in the result;
// no key, wrapped key or store id is printed. Idempotent: a row that already opens with the new key is skipped.

import { decrypt, encrypt } from "@/lib/crypto";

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

/** `only` limits the run to some stores (tests); a real run passes nothing and sees every row. */
export async function rewrapStoreKeys(from: Buffer, to: Buffer, only?: readonly string[]): Promise<Counts> {
  const { and, eq, inArray } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { storeKeys } = await import("@/db/schema");
  const rows = await db.select({ id: storeKeys.id, storeId: storeKeys.storeId, wrappedKey: storeKeys.wrappedKey }).from(storeKeys).where(only ? inArray(storeKeys.storeId, [...only]) : undefined);
  const counts: Counts = { rewrapped: 0, alreadyNew: 0, failed: 0 };
  for (const row of rows) {
    const plan = planRow(row, from, to);
    if (plan.kind === "skip") counts.alreadyNew += 1;
    else if (plan.kind === "fail") counts.failed += 1;
    else {
      // Compare-and-swap on the old wrapped value: a row changed meanwhile is not overwritten (it counts as failed, a rerun settles it).
      const done = await db.update(storeKeys).set({ wrappedKey: plan.wrappedKey }).where(and(eq(storeKeys.id, row.id), eq(storeKeys.wrappedKey, row.wrappedKey))).returning({ id: storeKeys.id });
      if (done.length > 0) counts.rewrapped += 1;
      else counts.failed += 1;
    }
  }
  return counts;
}

export const summary = (c: Counts) => `rewrapped ${c.rewrapped}, already new ${c.alreadyNew}, failed ${c.failed}`;
