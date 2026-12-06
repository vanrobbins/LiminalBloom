// The request log, written around each call (0.8.7 spec §5 steps 3 and 5, §4.2). `reserve` checks the person's daily limit and writes the
// `pending` row in ONE batch under an advisory lock, so two tabs at the limit cannot both pass (neon-http has no interactive
// transactions, but a batch is one). A refusal writes a `capped` row, never counted. `finish` closes a row once. Through `withStore`.

import "server-only";

import { eq, and, sql } from "drizzle-orm";

import { db } from "@/db";
import { aiRequests } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import type { AiProvider } from "./types";
import { midnight, windowsAt } from "./windows";

export type ReserveInput = { storeId: string; userId: string; name: string; provider: AiProvider; model: string; purpose: string; dailyCap: number | null; zone: string; now: Date };

/** `reserved: true` means the request may go ahead under `id`; otherwise `id` is the `capped` row written. */
export async function reserve(input: ReserveInput): Promise<{ reserved: boolean; id: string }> {
  const { storeId, userId, name, provider, model, purpose, dailyCap, zone, now } = input;
  const w = windowsAt(zone, now);
  const [, reservation] = await withStore(storeId, [
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${`ai:${storeId}:${userId}`}))`),
    db.execute(sql`insert into ai_requests (store_id, user_id, person_name, provider, model, purpose, started_at)
      select ${storeId}, ${userId}, ${name}, ${provider}::ai_provider, ${model}, ${purpose}, ${now.toISOString()}::timestamptz
      where ${dailyCap}::integer is null or (
        select count(*) from ai_requests where store_id = ${storeId} and user_id = ${userId} and outcome <> 'capped'
          and started_at >= ${midnight(w.today, zone)} and started_at < ${midnight(w.tomorrow, zone)}
      ) < ${dailyCap}::integer
      returning id`),
  ]);
  const got = reservation.rows[0] as { id: string } | undefined;
  if (got) return { reserved: true, id: got.id };
  const [capped] = await withStore(storeId, [
    db
      .insert(aiRequests)
      .values({ storeId, userId, personName: name, provider, model, purpose, outcome: "capped", startedAt: now, finishedAt: now })
      .returning({ id: aiRequests.id }),
  ]);
  return { reserved: false, id: capped[0].id };
}

/** Closes a `pending` row; a row already closed is left alone. */
export async function finish(storeId: string, id: string, result: { outcome: Exclude<(typeof aiRequests.$inferSelect)["outcome"], "pending" | "capped">; tokensIn: number; tokensOut: number }): Promise<void> {
  await withStore(storeId, [
    db
      .update(aiRequests)
      .set({ outcome: result.outcome, tokensIn: result.tokensIn, tokensOut: result.tokensOut, finishedAt: new Date() })
      .where(and(eq(aiRequests.id, id), eq(aiRequests.outcome, "pending"))),
  ]);
}
