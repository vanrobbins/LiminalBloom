// Migration 0035 against the dev database: a placement or an adjustment change hung or face-out on a table becomes folded,
// keeping its size, position and depth; a rack's row is untouched; a second run changes nothing (0.7.9.5 D2).
// Postgres is the thing under test.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramAdjustmentChanges, planogramPlacements } from "@/db/schema";
import { addAdjustment, change, empty, storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { addFixture } from "@/lib/planograms/test-planograms";
import { dropStores } from "@/lib/products/test-stores";

afterAll(dropStores);

// The UPDATE statements as the migration runs them, split at the breakpoints (SET LOCAL is a transaction setting, not a write).
const updates = () =>
  readFileSync(resolve("db/migrations/0035_table_folded_only.sql"), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.replace(/^(\s*--.*\n)+/, "").trim())
    .filter((s) => s.startsWith("UPDATE"));

async function runMigration(): Promise<number[]> {
  const counts: number[] = [];
  for (const statement of updates()) {
    const result = (await db.execute(sql.raw(statement))) as unknown as { rowCount?: number | null };
    counts.push(result.rowCount ?? 0);
  }
  return counts;
}

describe("migration 0035: table placements and changes are folded", () => {
  it("folds hung and face-out rows on a table, keeps the rack's, and is idempotent", async () => {
    const s = await storeWithPlanogram("table-folded-0035");
    const rack = await addFixture(s.store, { name: "Rack 9", type: "rack", faces: [{ side: "front", columns: 6, rows: 4 }] });
    const rackFaceId = rack.faceIds.front ?? "";

    const hungId = randomUUID();
    const faceOutId = randomUUID();
    const rackId = randomUUID();
    const base = { storeId: s.store, planogramId: s.planogramId, productId: s.f.productId, row: 1, rowSpan: 3, colSpan: 2, pieceCount: 2 };
    await db.insert(planogramPlacements).values([
      { ...base, id: hungId, faceId: s.f.faceId, presentation: "side_hung", col: 0, depth: 1 },
      { ...base, id: faceOutId, faceId: s.f.faceId, presentation: "face_out", col: 3, depth: 0 },
      { ...base, id: rackId, faceId: rackFaceId, presentation: "side_hung", col: 0, depth: 2 },
    ]);

    const adjustmentId = await addAdjustment(s);
    const changeId = randomUUID();
    await db.insert(planogramAdjustmentChanges).values({
      ...change(s, adjustmentId, { presentation: "side_hung", col: 4, row: 0, depth: 1 }),
      ...empty,
      id: changeId,
    });

    const placementOf = async (id: string) => (await db.select().from(planogramPlacements).where(eq(planogramPlacements.id, id)))[0];
    const shape = (r: { col: number; row: number; colSpan: number; rowSpan: number; depth: number }) => [r.col, r.row, r.colSpan, r.rowSpan, r.depth];
    const hungBefore = await placementOf(hungId);
    const rackBefore = await placementOf(rackId);

    const first = await runMigration();
    expect(first).toEqual([2, 1]);

    expect((await placementOf(faceOutId)).presentation).toBe("folded");
    const hungAfter = await placementOf(hungId);
    expect(hungAfter.presentation).toBe("folded");
    expect(shape(hungAfter)).toEqual(shape(hungBefore));
    expect(await placementOf(rackId)).toEqual(rackBefore);

    const [adjusted] = await db.select().from(planogramAdjustmentChanges).where(eq(planogramAdjustmentChanges.id, changeId));
    expect(adjusted.presentation).toBe("folded");
    expect(shape(adjusted)).toEqual([4, 0, 2, 2, 1]);

    // Second run: nothing is hung or face-out on a table any more.
    expect(await runMigration()).toEqual([0, 0]);
  });
});
