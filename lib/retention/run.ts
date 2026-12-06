// The daily retention run (0.8.10.5 D9). Each rule is its own statement so one failing table doesn't stop the others;
// the four guarded tables are deleted in a `db.batch` (one transaction) that first turns the transaction-local
// `liminal.retention` setting on, which migration 0045's triggers require. Nothing else in the app sets it. The setting
// dies with the transaction, so the next request is as strict as ever. Then the store-leftovers sweep, best effort.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { sweepStoreLeftovers } from "@/lib/stores/sweep";

import { deleteSql, RETENTION_RULES } from "./rules";

export type RetentionResult = { deleted: Record<string, number>; failed: string[]; sweep: { tried: number; clean: number } | null };

const count = (rows: unknown) => ((rows as { rows?: { n: number }[] }).rows?.[0]?.n ?? 0) as number;

export async function runRetention(): Promise<RetentionResult> {
  const deleted: Record<string, number> = {};
  const failed: string[] = [];
  for (const rule of RETENTION_RULES) {
    try {
      const statement = db.execute(sql.raw(deleteSql(rule)));
      if (rule.guarded) {
        const results = await db.batch([db.execute(sql`select set_config('liminal.retention', 'on', true)`), statement] as never);
        deleted[rule.id] = count((results as unknown[])[1]);
      } else {
        deleted[rule.id] = count(await statement);
      }
    } catch (error) {
      failed.push(rule.id);
      console.error(`retention rule ${rule.id} failed`, error instanceof Error ? error.message : error);
    }
  }
  let sweep: RetentionResult["sweep"] = null;
  try {
    sweep = await sweepStoreLeftovers({ limit: 25 });
  } catch (error) {
    console.error("retention: store sweep failed", error instanceof Error ? error.message : error);
  }
  return { deleted, failed, sweep };
}
