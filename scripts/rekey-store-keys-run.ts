// Gives every store a fresh key under a new master key when the old master key is lost (Van 12-04: the prod key was saved as a
// Vercel "Sensitive" value and cannot be read back, so keys:rewrap cannot open the old rows). Safe only while nothing is sealed
// with a store key: the old rows open nothing anyone needs, so they are deleted and one new active row takes their place.
// Refuses when SEALED_COLUMNS lists any column (0.8.7 on): then a lost master key means lost data, and this script must not hide it.
// Counts only in the result; no key, wrapped key or store id is printed. Idempotent: a store whose every row opens with the new
// key is skipped.

import { parse } from "dotenv";

import { decrypt, encrypt, generateKey } from "@/lib/crypto";

import { RewrapError } from "./rewrap-store-keys-args";

export const REKEY_FILE = ".keys.rekey";
export const REKEY_PHRASE = "rekey production stores";

export type RekeyCounts = { rekeyed: number; alreadyNew: number };

const opens = (wrapped: string, key: Buffer, storeId: string) => {
  try {
    decrypt(wrapped, key, storeId);
    return true;
  } catch {
    return false;
  }
};

/** The new master key from the file's text, or the one-line reason there is not. */
export function parseRekeyFile(text: string): { to: Buffer } | { error: string } {
  const value = parse(text).REKEY_TO;
  if (!value?.trim()) return { error: `${REKEY_FILE} has no REKEY_TO.` };
  const to = Buffer.from(value.trim(), "base64");
  return to.length === 32 ? { to } : { error: `REKEY_TO must be 32 bytes, base64 encoded; got ${to.length}.` };
}

// A failed query's own message lists its values (the wrapped keys): nothing of it is kept.
const failed = (): never => {
  throw new RewrapError("The database refused a query. Nothing from it is shown, because it can hold stored keys. Run again.");
};

type Row = { id: string; storeId: string; wrappedKey: string; version: number; status: "active" | "retired" };

/** Every store with what its key rows look like under `to` (`only` limits it to some stores, for tests). */
async function storesAndRows(only?: readonly string[]) {
  const { inArray } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { organization } = await import("@/db/auth-schema");
  const { storeKeys } = await import("@/db/schema");
  const stores = await db.select({ id: organization.id }).from(organization).where(only ? inArray(organization.id, [...only]) : undefined).catch(failed);
  const rows: Row[] = await db
    .select({ id: storeKeys.id, storeId: storeKeys.storeId, wrappedKey: storeKeys.wrappedKey, version: storeKeys.version, status: storeKeys.status })
    .from(storeKeys)
    .where(only ? inArray(storeKeys.storeId, [...only]) : undefined)
    .catch(failed);
  return stores.map((s) => ({ storeId: s.id, rows: rows.filter((r) => r.storeId === s.id) }));
}

/** A store is done when it has an active key and every one of its rows opens with `to`. */
const done = (storeId: string, rows: readonly Row[], to: Buffer) => rows.some((r) => r.status === "active") && rows.every((r) => opens(r.wrappedKey, to, storeId));

export type RekeyCheck = { stores: number; done: number; todo: number };

/** Read-only: how many stores already have a key under `to` and nothing else. Writes nothing. */
export async function checkRekey(to: Buffer, only?: readonly string[]): Promise<RekeyCheck> {
  const all = await storesAndRows(only);
  const finished = all.filter((s) => done(s.storeId, s.rows, to)).length;
  return { stores: all.length, done: finished, todo: all.length - finished };
}

export const rekeyCheckSummary = (c: RekeyCheck) => `${c.stores} stores: ${c.done} keyed under REKEY_TO, ${c.todo} still to rekey`;

/**
 * Per store, one batch: lock the store's rotation, delete its key rows that `to` cannot open, insert the next version wrapped with
 * `to` as the active key (unless an active row under `to` is kept), and log `rotated` for it and `retired` for the old active
 * version. Refuses when anything is sealed with store keys.
 */
export async function rekeyStores(to: Buffer, only?: readonly string[], sealedColumns?: readonly unknown[]): Promise<RekeyCounts> {
  const sealed = sealedColumns ?? (await import("@/lib/keys/sealed")).SEALED_COLUMNS;
  if (sealed.length > 0) {
    throw new RewrapError("Values are sealed with store keys now (SEALED_COLUMNS is not empty). Rekeying would lose them. Stopped; nothing changed.");
  }
  const { and, eq, inArray, sql } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { keyEvents, storeKeys } = await import("@/db/schema");

  const counts: RekeyCounts = { rekeyed: 0, alreadyNew: 0 };
  for (const { storeId, rows } of await storesAndRows(only)) {
    if (done(storeId, rows, to)) {
      counts.alreadyNew += 1;
      continue;
    }
    const dead = rows.filter((r) => !opens(r.wrappedKey, to, storeId));
    const keptActive = rows.find((r) => r.status === "active" && !dead.includes(r));
    const oldActive = rows.find((r) => r.status === "active" && dead.includes(r));
    const next = Math.max(0, ...rows.map((r) => r.version)) + 1;
    type Step = Parameters<typeof db.batch>[0][number];
    const steps: Step[] = [
      db.execute(sql`select pg_advisory_xact_lock(hashtext(${"store-key:" + storeId}))`),
      db.delete(storeKeys).where(and(eq(storeKeys.storeId, storeId), inArray(storeKeys.id, dead.map((r) => r.id)))),
    ];
    if (!keptActive) {
      steps.push(
        db.insert(storeKeys).values({ storeId, wrappedKey: encrypt(generateKey().toString("base64"), to, storeId), version: next, status: "active" }),
        db.insert(keyEvents).values({ storeId, event: rows.length === 0 ? "created" : "rotated", keyVersion: next }),
      );
    }
    if (oldActive) steps.push(db.insert(keyEvents).values({ storeId, event: "retired", keyVersion: oldActive.version }));
    await db.batch(steps as [Step, ...Step[]]).catch(failed);
    counts.rekeyed += 1;
  }
  return counts;
}

export const rekeySummary = (c: RekeyCounts) => `rekeyed ${c.rekeyed}, already new ${c.alreadyNew}`;
