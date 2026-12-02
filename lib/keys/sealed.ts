// Sealed columns and the re-seal sweep after a rotation (0.7.8 spec 5.2 step 3). SEALED_COLUMNS is empty in 0.7.8: nothing is sealed
// yet (0.8.7 registers the AI key column). Neon-http has no interactive transactions, so the sweep reads, re-seals and writes back
// one value at a time with a compare-and-swap; a value that changed meanwhile was written under the new active key, so a miss is fine.

import "server-only";

import { and, eq, isNotNull, not, like } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { keyEvents } from "@/db/schema";
import { decryptForStore, encryptForStore } from "@/lib/store-keys";

import { formatSealed } from "./seal-format";

/** One column that holds sealed values: its table, row id, the sealed column (and its property name, for the update), and the column naming the owning store. */
export type SealedColumn = { table: PgTable; id: PgColumn; column: PgColumn; field: string; storeId: PgColumn };

export const SEALED_COLUMNS: readonly SealedColumn[] = [];

/** Re-seal every value of the store that is not on `newVersion`, then log `retired` for `oldVersion` once none is left on it. Counts only. */
export async function sweepStore(storeId: string, oldVersion: number, newVersion: number, registry: readonly SealedColumn[] = SEALED_COLUMNS): Promise<{ resealed: number; left: number }> {
  let resealed = 0;
  let left = 0;
  const onNew = (c: SealedColumn) => like(c.column, `${formatSealed(newVersion, "")}%`);
  for (const entry of registry) {
    const rows = await db
      .select({ id: entry.id, sealed: entry.column })
      .from(entry.table)
      .where(and(eq(entry.storeId, storeId), isNotNull(entry.column), not(onNew(entry))));
    for (const row of rows) {
      const sealed = row.sealed as string;
      const fresh = await encryptForStore(storeId, await decryptForStore(storeId, sealed));
      const done = await db.update(entry.table).set({ [entry.field]: fresh }).where(and(eq(entry.id, row.id as string), eq(entry.column, sealed))).returning({ id: entry.id });
      if (done.length > 0) resealed += 1;
    }
    const remaining = await db
      .select({ id: entry.id })
      .from(entry.table)
      .where(and(eq(entry.storeId, storeId), like(entry.column, `${formatSealed(oldVersion, "")}%`)));
    left += remaining.length;
  }
  if (left === 0) await db.insert(keyEvents).values({ storeId, event: "retired", keyVersion: oldVersion });
  return { resealed, left };
}
