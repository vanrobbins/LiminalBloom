// The store's AI connection: read it (no key), save, replace, change model, set the daily limit, remove (0.8.7 spec §4.1).
// Every change is one statement through `withStore`: a data-modifying CTE does the write with a version compare-and-swap and the
// access_events row in the same statement, so a stale version writes nothing and logs nothing. The key arrives here only to be sealed
// (`encryptForStore`); nothing here selects or returns `sealed_key`, and no query has it in RETURNING.

import "server-only";

import { eq, getTableColumns, sql } from "drizzle-orm";

import { db } from "@/db";
import { storeAiConnections } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { encryptForStore } from "@/lib/store-keys";

import type { AiProvider } from "./types";

/** What the page may know: never the key, only its last four characters. */
export type AiConnection = { provider: AiProvider; keyLast4: string; model: string; dailyCap: number | null; connectedByName: string; version: number; updatedAt: Date };
export type AiActor = { storeId: string; userId: string; name: string };
export type Written = { ok: true; connection: AiConnection } | { ok: false; reason: "stale" | "not_connected" };

// Every column but sealed_key: a bare select() is refused by the column grant.
const { sealedKey: _sealed, ...READABLE } = getTableColumns(storeAiConnections);
void _sealed;

export async function readConnection(storeId: string): Promise<AiConnection | null> {
  const [rows] = await withStore(storeId, [db.select(READABLE).from(storeAiConnections).where(eq(storeAiConnections.storeId, storeId))]);
  const row = rows[0];
  return row ? { provider: row.provider, keyLast4: row.keyLast4, model: row.model, dailyCap: row.dailyCap, connectedByName: row.connectedByName, version: row.version, updatedAt: row.updatedAt } : null;
}

/** Runs `write` (a data-modifying statement returning `store_id`) and logs `event` in the same statement; true when a row was written. */
async function writeLogged(actor: AiActor, write: ReturnType<typeof sql>, event: string, detail: Record<string, unknown>): Promise<boolean> {
  try {
    const [done] = await withStore(actor.storeId, [
      db.execute(sql`with done as (${write})
      insert into access_events (store_id, actor_id, actor_name, event, detail)
      select store_id, ${actor.userId}, ${actor.name}, ${event}, ${JSON.stringify(detail)}::jsonb from done returning id`),
    ]);
    return done.rows.length > 0;
  } catch (error) {
    // A driver error's message carries the statement's parameters, which here include the sealed key. Log the code only.
    const code = (error as { cause?: { code?: unknown }; code?: unknown } | null)?.cause?.code ?? (error as { code?: unknown } | null)?.code;
    console.error("AI connection write failed", typeof code === "string" ? code : "unknown");
    throw new Error("AI connection write failed");
  }
}

async function after(actor: AiActor, wrote: boolean, missing: "stale" | "not_connected" = "stale"): Promise<Written> {
  if (!wrote) return { ok: false, reason: (await readConnection(actor.storeId)) ? "stale" : missing };
  const connection = await readConnection(actor.storeId);
  return connection ? { ok: true, connection } : { ok: false, reason: "not_connected" };
}

/**
 * Connect (`expectedVersion` 0, no row yet) or replace the key (`expectedVersion` = the row's version). The caller has already
 * re-listed the models with this key and checked `model` is among them.
 */
export async function saveConnection(actor: AiActor, input: { provider: AiProvider; key: string; model: string; expectedVersion: number }): Promise<Written> {
  const sealed = await encryptForStore(actor.storeId, input.key);
  const last4 = input.key.slice(-4);
  const detail = { provider: input.provider, model: input.model, last4 };
  if (input.expectedVersion === 0) {
    const wrote = await writeLogged(
      actor,
      sql`insert into store_ai_connections (store_id, provider, sealed_key, key_last4, model, connected_by_name)
        values (${actor.storeId}, ${input.provider}, ${sealed}, ${last4}, ${input.model}, ${actor.name}) on conflict (store_id) do nothing returning store_id`,
      "ai_connected",
      detail,
    );
    return after(actor, wrote);
  }
  const wrote = await writeLogged(
    actor,
    sql`update store_ai_connections set provider = ${input.provider}, sealed_key = ${sealed}, key_last4 = ${last4}, model = ${input.model}, connected_by_name = ${actor.name}, version = version + 1, updated_at = now()
      where store_id = ${actor.storeId} and version = ${input.expectedVersion} returning store_id`,
    "ai_key_replaced",
    detail,
  );
  return after(actor, wrote);
}

/** The caller re-listed the models with the stored key and checked `model` is among them. */
export async function changeModel(actor: AiActor, model: string, from: string, expectedVersion: number): Promise<Written> {
  const wrote = await writeLogged(
    actor,
    sql`update store_ai_connections set model = ${model}, version = version + 1, updated_at = now() where store_id = ${actor.storeId} and version = ${expectedVersion} returning store_id`,
    "ai_model_changed",
    { from, to: model },
  );
  return after(actor, wrote, "not_connected");
}

/** `null` removes the limit. Needs a connection: the limit lives on its row. */
export async function setDailyCap(actor: AiActor, cap: number | null, from: number | null, expectedVersion: number): Promise<Written> {
  const wrote = await writeLogged(
    actor,
    sql`update store_ai_connections set daily_cap = ${cap}, version = version + 1, updated_at = now() where store_id = ${actor.storeId} and version = ${expectedVersion} returning store_id`,
    "ai_cap_changed",
    { from, to: cap },
  );
  return after(actor, wrote, "not_connected");
}

/** Deletes the row, and with it the sealed key and the limit. The request log stays. */
export async function removeConnection(actor: AiActor, expectedVersion: number): Promise<{ ok: true } | { ok: false; reason: "stale" | "not_connected" }> {
  const wrote = await writeLogged(
    actor,
    sql`delete from store_ai_connections where store_id = ${actor.storeId} and version = ${expectedVersion} returning store_id`,
    "ai_disconnected",
    {},
  );
  if (wrote) return { ok: true };
  return { ok: false, reason: (await readConnection(actor.storeId)) ? "stale" : "not_connected" };
}
