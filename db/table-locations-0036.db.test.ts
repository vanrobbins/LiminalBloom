// Migration 0036 against the dev database: a floor location hung or face-out on a table becomes folded, keeping its size,
// position and depth; a rack's location is untouched; a second run changes nothing (0.7.9.5 U6-02). Postgres is the thing under test.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { and, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { productLocations } from "@/db/schema";
import { storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { addFixture, addProduct } from "@/lib/planograms/test-planograms";
import { dropStores } from "@/lib/products/test-stores";

afterAll(dropStores);

const updates = () =>
  readFileSync(resolve("db/migrations/0036_table_locations_folded.sql"), "utf8")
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

describe("migration 0036: table locations are folded", () => {
  it("folds a hung location on a table, keeps the rack's, and is idempotent", async () => {
    const s = await storeWithPlanogram("table-locations-0036");
    const rack = await addFixture(s.store, { name: "Rack 9", type: "rack", faces: [{ side: "front", columns: 6, rows: 4 }] });
    const tee = await addProduct(s.store, s.f.categoryId, "Pocket Tee");
    const cap = await addProduct(s.store, s.f.categoryId, "Wool Cap");
    const place = { storeId: s.store, col: 3, row: 0, colSpan: 2, rowSpan: 3, depth: 1 };
    await db.insert(productLocations).values([
      { ...place, productId: tee, presentation: "side_hung", faceId: s.f.faceId },
      { ...place, col: 0, productId: cap, presentation: "side_hung", faceId: rack.faceIds.front ?? "" },
    ]);
    const rowOf = async (productId: string) =>
      (await db.select().from(productLocations).where(and(eq(productLocations.storeId, s.store), eq(productLocations.productId, productId))))[0];
    const capBefore = await rowOf(cap);

    expect(await runMigration()).toEqual([1]);
    expect(await rowOf(tee)).toMatchObject({ presentation: "folded", col: 3, row: 0, colSpan: 2, rowSpan: 3, depth: 1 });
    expect(await rowOf(cap)).toEqual(capBefore);
    expect(await runMigration()).toEqual([0]);
  });
});
