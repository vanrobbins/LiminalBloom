// What the daily retention run deletes (0.8.10.5 D9; DECISIONS "Retention rules"). A pure list: each rule is one table, one
// age test and a batch cap, so the cron can run them one statement at a time and the tests can read the ages. `guarded`
// tables have an insert-only trigger that lets a delete through only inside lib/retention/run.ts's transaction-local setting,
// and only for a row past 24 months (migration 0045); the age here must be the one the trigger allows or older.

export const BATCH = 5000;

export type RetentionRule = {
  /** Shown in the logged counts. */
  id: string;
  table: string;
  /** SQL for the rows to delete, written against the table's own columns. Static text, never built from input. */
  where: string;
  /** True for the four insert-only tables: deleted with the retention setting on. */
  guarded: boolean;
};

export const RETENTION_RULES: readonly RetentionRule[] = [
  { id: "sessions", table: "session", where: `"expires_at" < now() - interval '30 days'`, guarded: false },
  { id: "verifications", table: "verification", where: `"expires_at" < now()`, guarded: false },
  { id: "invitations", table: "invitation", where: `("expires_at" < now() - interval '30 days' or ("status" <> 'pending' and "created_at" < now() - interval '30 days'))`, guarded: false },
  { id: "company-invitations", table: "company_invitations", where: `("expires_at" < now() - interval '30 days' or ("status" <> 'pending' and "created_at" < now() - interval '30 days'))`, guarded: false },
  { id: "plan-shares", table: "schedule_plan_shares", where: `"user_id" is null and "created_at" < now() - interval '90 days'`, guarded: false },
  { id: "access-events", table: "access_events", where: `"created_at" < now() - interval '24 months'`, guarded: false },
  { id: "company-events", table: "company_events", where: `"created_at" < now() - interval '24 months'`, guarded: true },
  { id: "platform-events", table: "platform_events", where: `"created_at" < now() - interval '24 months'`, guarded: true },
  { id: "key-events", table: "key_events", where: `"created_at" < now() - interval '24 months'`, guarded: true },
  { id: "store-deletions", table: "store_deletions", where: `"cleanup_done_at" is not null and "created_at" < now() - interval '24 months'`, guarded: true },
  { id: "help-requests", table: "help_requests", where: `"status" = 'closed' and "updated_at" < now() - interval '24 months'`, guarded: false },
  { id: "company-requests", table: "company_requests", where: `"status" <> 'pending' and "updated_at" < now() - interval '24 months'`, guarded: false },
  { id: "ai-requests", table: "ai_requests", where: `"started_at" < now() - interval '13 months'`, guarded: false },
];

/** The statement for one rule: at most BATCH rows by physical address, counted from the delete's own `returning`. */
export function deleteSql(rule: RetentionRule): string {
  return `with gone as (delete from "${rule.table}" where ctid in (select ctid from "${rule.table}" where ${rule.where} limit ${BATCH}) returning 1) select count(*)::int as n from gone`;
}
