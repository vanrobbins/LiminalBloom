// What the AI connection spec reads and writes straight in the development database: the stored connection row (to prove the key is
// sealed) and a few finished requests (so the Hub's "AI this week" card has something to say). Rows go with the disposable store
// (clearAccounts deletes it; both tables cascade).

import { sql } from "./map-store";

/** The disposable account's store id and user id. */
export async function ownStore(email: string): Promise<{ storeId: string; userId: string }> {
  const [row] = await sql()`select m.organization_id as store_id, u.id as user_id from member m join "user" u on u.id = m.user_id where u.email = ${email} limit 1`;
  return { storeId: String(row.store_id), userId: String(row.user_id) };
}

/** The stored connection, key column included (read as the owner, which is how the server reads it). Null when there is none. */
export async function storedConnection(storeId: string): Promise<{ sealedKey: string; keyLast4: string; model: string; dailyCap: number | null } | null> {
  const [row] = await sql()`select sealed_key, key_last4, model, daily_cap from store_ai_connections where store_id = ${storeId}`;
  return row ? { sealedKey: String(row.sealed_key), keyLast4: String(row.key_last4), model: String(row.model), dailyCap: row.daily_cap === null ? null : Number(row.daily_cap) } : null;
}

/** `count` finished requests made now by this person. */
export async function seedRequests(storeId: string, userId: string, name: string, count: number): Promise<void> {
  const db = sql();
  for (let i = 0; i < count; i++) {
    await db`insert into ai_requests (store_id, user_id, person_name, provider, model, purpose, tokens_in, tokens_out, outcome, finished_at)
      values (${storeId}, ${userId}, ${name}, 'anthropic', 'claude-sonnet-5-5', 'seed_test', 100, 50, 'ok', now())`;
  }
}

export async function requestCount(storeId: string): Promise<number> {
  const [row] = await sql()`select count(*)::int as n from ai_requests where store_id = ${storeId}`;
  return Number(row.n);
}
