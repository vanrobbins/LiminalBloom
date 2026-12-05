// A personal plan's counterpart of the app's `withStore` (0.8.4 spec §7.2): one batch scoped to the plan with `app.plan_id`
// (what 0040's `plan_isolation` policies read), run as the role row-level security applies to. The plan id comes from
// `planAccess`, never from a request. Settings are LOCAL, so they end with the transaction.

import "server-only";

import { sql } from "drizzle-orm";
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";

import type { Db } from "@liminal-bloom/db";

import type { Queries } from "./server-types";

export async function withPlan<Q extends Queries>(db: Db, planId: string, queries: Q): Promise<BatchResponse<Q>> {
  if (!planId) throw new Error("withPlan needs a plan id.");
  const setup: BatchItem<"pg">[] = [
    db.execute(sql`select set_config('app.plan_id', ${planId}, true)`),
    db.execute(sql`set local role app_store_user`),
  ];
  const results = await db.batch([...setup, ...queries] as never);
  // Drop the two setup results; callers get theirs in the order they gave them.
  return (results as unknown[]).slice(2) as unknown as BatchResponse<Q>;
}
