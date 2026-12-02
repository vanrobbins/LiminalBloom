// Rotating a store's encryption key (0.7.8 spec 5.2). Server only, owner `db`. One batch (atomic on neon-http) locks the store's
// rotation, retires the old key, inserts the next version and logs both events; the sweep then re-seals values (none exist in 0.7.8).
// A racing rotation loses on the one-active or version-unique index, whose name in the error maps to "stale". Never logs a key.

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { accessEvents, keyEvents, storeKeys } from "@/db/schema";
import { newWrappedKey } from "@/lib/store-keys";

import { sweepStore } from "./sealed";

export type Rotation = { ok: true; version: number } | { ok: false; reason: "stale" | "missing" };

const LOST_RACE = /store_keys_one_active|store_keys_store_version_unique/;

/** The constraint name lives in the cause's message (drizzle wraps a failed query). */
function lostRace(error: unknown): boolean {
  const failure = error as Error & { cause?: unknown };
  const text = `${failure?.message ?? ""} ${failure?.cause instanceof Error ? failure.cause.message : ""}`;
  return LOST_RACE.test(text);
}

/**
 * Rotate the store's key if its active version is still `expectedVersion`. A store with no active key (an older store from before
 * every store got one) is reported `missing`, never thrown.
 */
export async function rotateStoreKey(storeId: string, actor: { userId: string; name: string }, expectedVersion: number): Promise<Rotation> {
  const [old] = await db.select({ version: storeKeys.version }).from(storeKeys).where(and(eq(storeKeys.storeId, storeId), eq(storeKeys.status, "active")));
  if (!old) return { ok: false, reason: "missing" };
  if (old.version !== expectedVersion) return { ok: false, reason: "stale" };

  const next = old.version + 1;
  try {
    await db.batch([
      db.execute(sql`select pg_advisory_xact_lock(hashtext(${"store-key:" + storeId}))`),
      // The guard: only the active row retires, so an already retired version keeps the time it was retired.
      db.update(storeKeys).set({ status: "retired", retiredAt: new Date() }).where(and(eq(storeKeys.storeId, storeId), eq(storeKeys.status, "active"))),
      db.insert(storeKeys).values({ storeId, wrappedKey: newWrappedKey(storeId), version: next, status: "active" }),
      db.insert(keyEvents).values({ storeId, event: "rotated", keyVersion: next, actorId: actor.userId }),
      db.insert(accessEvents).values({ storeId, actorId: actor.userId, actorName: actor.name, event: "store_key_rotated", detail: { version: next } }),
    ]);
  } catch (error) {
    if (lostRace(error)) return { ok: false, reason: "stale" };
    throw error;
  }

  // The rotation is committed: a sweep error must not read as a failed rotation. The sweep is safe to run again later.
  try {
    await sweepStore(storeId, next);
  } catch (error) {
    console.error("rotateStoreKey: re-seal sweep did not finish", storeId, next, error instanceof Error ? error.name : "error");
  }
  return { ok: true, version: next };
}
