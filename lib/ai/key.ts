// The only place the AI key is read (0.8.7 spec §3, §7). The store role cannot select `sealed_key`; this uses the owner `db`, as
// lib/store-keys.ts does for `store_keys`, and opens the value with the store's key. The key goes back only to `callAi` and the
// action that re-lists models; it is never returned to the browser, logged, or put in an error message.

import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { storeAiConnections } from "@/db/schema";
import { decryptForStore } from "@/lib/store-keys";

import type { AiProvider } from "./types";

export type StoredKey =
  | { ok: true; provider: AiProvider; key: string; model: string; dailyCap: number | null; version: number }
  | { ok: false; reason: "none" | "unreadable" };

export async function readStoredKey(storeId: string): Promise<StoredKey> {
  const [row] = await db.select().from(storeAiConnections).where(eq(storeAiConnections.storeId, storeId));
  if (!row) return { ok: false, reason: "none" };
  try {
    return { ok: true, provider: row.provider, key: await decryptForStore(storeId, row.sealedKey), model: row.model, dailyCap: row.dailyCap, version: row.version };
  } catch (error) {
    // The store's key changed or the value is damaged: say which store, never the value or the error text.
    console.error("AI key could not be opened for store", storeId, error instanceof Error ? error.name : "error");
    return { ok: false, reason: "unreadable" };
  }
}
