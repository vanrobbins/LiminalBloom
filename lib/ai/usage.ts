// What the AI log says (0.8.7 spec §4.2). Store week and month, and who used it, for the Store page card; the person's own count today for
// `aiStatusFor`. Through `withStore`, in the store's zone (see windows.ts). `capped` rows are not requests (they never reached the
// provider) and are counted apart. A `pending` row older than 10 minutes counts as a failed request.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { withStore } from "@/lib/db/with-store";

import { midnight, windowsAt } from "./windows";

export type PersonUsage = { userId: string | null; name: string; week: number; month: number; tokensMonth: number; share: number };
export type AiUsage = { week: number; month: number; tokensMonth: number; failedMonth: number; cappedMonth: number; cappedWeek: number; people: PersonUsage[] };

const STALE_PENDING_MS = 10 * 60_000;

export async function usageFor(storeId: string, zone: string, now: Date = new Date()): Promise<AiUsage> {
  const w = windowsAt(zone, now);
  const month = midnight(w.monthStart, zone);
  const week = midnight(w.weekStart, zone);
  const stale = new Date(now.getTime() - STALE_PENDING_MS).toISOString();
  const [people, other] = await withStore(storeId, [
    db.execute(sql`select user_id, max(person_name) as name,
        count(*) filter (where started_at >= ${week}) as week, count(*) as month, coalesce(sum(tokens_in + tokens_out), 0) as tokens
      from ai_requests where store_id = ${storeId} and outcome <> 'capped' and started_at >= ${month} group by user_id`),
    db.execute(sql`select count(*) filter (where outcome = 'capped') as capped, count(*) filter (where outcome = 'capped' and started_at >= ${week}) as capped_week,
        count(*) filter (where outcome not in ('capped', 'ok', 'pending') or (outcome = 'pending' and started_at < ${stale}::timestamptz)) as failed
      from ai_requests where store_id = ${storeId} and started_at >= ${month}`),
  ]);
  const rows = (people.rows as { user_id: string | null; name: string; week: string; month: string; tokens: string }[]).map((r) => ({
    userId: r.user_id,
    name: r.user_id === null ? "Former person" : r.name,
    week: Number(r.week),
    month: Number(r.month),
    tokensMonth: Number(r.tokens),
  }));
  const total = rows.reduce((n, r) => n + r.month, 0);
  const list: PersonUsage[] = rows
    .map((r) => ({ ...r, share: total === 0 ? 0 : Math.round((r.month / total) * 100) }))
    .sort((a, b) => b.month - a.month || a.name.localeCompare(b.name));
  const counts = other.rows[0] as { capped: string; capped_week: string; failed: string };
  return {
    week: rows.reduce((n, r) => n + r.week, 0),
    month: total,
    tokensMonth: rows.reduce((n, r) => n + r.tokensMonth, 0),
    failedMonth: Number(counts.failed),
    cappedMonth: Number(counts.capped),
    cappedWeek: Number(counts.capped_week),
    people: list,
  };
}

/** The person's own requests today in the store's day (not counting limit refusals). */
export async function usedToday(storeId: string, userId: string, zone: string, now: Date = new Date()): Promise<number> {
  const w = windowsAt(zone, now);
  const [res] = await withStore(storeId, [
    db.execute(sql`select count(*) as n from ai_requests where store_id = ${storeId} and user_id = ${userId} and outcome <> 'capped'
      and started_at >= ${midnight(w.today, zone)} and started_at < ${midnight(w.tomorrow, zone)}`),
  ]);
  return Number((res.rows[0] as { n: string }).n);
}
