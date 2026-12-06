// Sealed columns and the re-seal sweep after a rotation (0.7.8 spec 5.2 step 3). SEALED_COLUMNS holds the AI connection key (0.8.7).
// Neon-http has no interactive transactions, so the sweep reads, re-seals and writes back one value at a time with a compare-and-swap; a value that changed meanwhile was written under the new active key, so a miss is fine.

import "server-only";

import { and, eq, isNotNull, not, like } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { keyEvents, storeAiConnections, storeKeys } from "@/db/schema";
import { decryptForStore, encryptForStore } from "@/lib/store-keys";

import { formatSealed, parseSealed } from "./seal-format";

/** One column that holds sealed values: its table, row id, the sealed column (and its property name, for the update), and the column naming the owning store. */
export type SealedColumn = { table: PgTable; id: PgColumn; column: PgColumn; field: string; storeId: PgColumn };

export const SEALED_COLUMNS: readonly SealedColumn[] = [
  // The AI connection's key (0.8.7): one row per store, so the row id is the store id.
  { table: storeAiConnections, id: storeAiConnections.storeId, column: storeAiConnections.sealedKey, field: "sealedKey", storeId: storeAiConnections.storeId },
];

/** The version a sealed value is on, or null when it carries none. */
function versionOf(sealed: string): number | null {
  try {
    return parseSealed(sealed).version;
  } catch {
    return null;
  }
}

/**
 * Re-seal every value of the store that is not on `newVersion`, then log `retired` for each retired version of the store that no value
 * is left on and that has no `retired` event yet (so a version skipped by earlier sweeps is logged too, and a re-run adds nothing).
 * An error on one value or column leaves that value where it is and counts it as left; nothing is retired then. Counts only.
 */
export async function sweepStore(storeId: string, newVersion: number, registry: readonly SealedColumn[] = SEALED_COLUMNS): Promise<{ resealed: number; left: number }> {
  let resealed = 0;
  let left = 0;
  let unknown = false;
  const stillOn = new Set<number>();
  const notOnNew = (c: SealedColumn) => and(eq(c.storeId, storeId), isNotNull(c.column), not(like(c.column, `${formatSealed(newVersion, "")}%`)));
  for (const entry of registry) {
    try {
      const rows = await db.select({ id: entry.id, sealed: entry.column }).from(entry.table).where(notOnNew(entry));
      for (const row of rows) {
        try {
          const sealed = row.sealed as string;
          const fresh = await encryptForStore(storeId, await decryptForStore(storeId, sealed));
          const done = await db.update(entry.table).set({ [entry.field]: fresh }).where(and(eq(entry.id, row.id as string), eq(entry.column, sealed))).returning({ id: entry.id });
          if (done.length > 0) resealed += 1;
        } catch {
          // Left on its version; counted below.
        }
      }
      const remaining = await db.select({ sealed: entry.column }).from(entry.table).where(notOnNew(entry));
      for (const row of remaining) {
        left += 1;
        const version = versionOf(row.sealed as string);
        if (version === null) unknown = true;
        else stillOn.add(version);
      }
    } catch {
      left += 1;
      unknown = true;
    }
  }
  if (unknown) return { resealed, left };

  const retired = await db.select({ version: storeKeys.version }).from(storeKeys).where(and(eq(storeKeys.storeId, storeId), eq(storeKeys.status, "retired")));
  const logged = await db.select({ version: keyEvents.keyVersion }).from(keyEvents).where(and(eq(keyEvents.storeId, storeId), eq(keyEvents.event, "retired")));
  const done = new Set(logged.map((e) => e.version));
  const due = retired.map((k) => k.version).filter((v) => v < newVersion && !stillOn.has(v) && !done.has(v));
  if (due.length > 0) await db.insert(keyEvents).values(due.map((keyVersion) => ({ storeId, event: "retired" as const, keyVersion })));
  return { resealed, left };
}
