// The stored skips of store setup (0.8.9 spec §4.3): a row is inserted or deleted, never updated. Through `withStore`,
// so the store's row-level security applies; the caller has already checked the step's switch.

import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { storeSetupSkips } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";

import type { Skip } from "./steps";
import type { StepKey } from "./words";

export type SkipActor = { storeId: string; userId: string; name: string };

export async function readSkips(storeId: string): Promise<Skip[]> {
  const [rows] = await withStore(storeId, [db.select({ step: storeSetupSkips.step, name: storeSetupSkips.skippedByName }).from(storeSetupSkips).where(eq(storeSetupSkips.storeId, storeId))]);
  return rows;
}

/** Skips each step; one already skipped keeps its first row (idempotent). */
export async function insertSkips(actor: SkipActor, steps: readonly StepKey[]): Promise<void> {
  if (steps.length === 0) return;
  await withStore(actor.storeId, [
    db
      .insert(storeSetupSkips)
      .values(steps.map((step) => ({ storeId: actor.storeId, step, skippedBy: actor.userId, skippedByName: actor.name })))
      .onConflictDoNothing(),
  ]);
}

export async function deleteSkip(storeId: string, step: StepKey): Promise<void> {
  await withStore(storeId, [db.delete(storeSetupSkips).where(and(eq(storeSetupSkips.storeId, storeId), inArray(storeSetupSkips.step, [step])))]);
}
