// Where a rack in a run reads in Search (run names spec §2): the run's name, then the rack's
// own name or its place. Against the dev database.

import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { fixtureFaces, fixtures, frameRuns, productLocations, products, storeProducts } from "@/db/schema";

import { locationsFor } from "./locations";
import { catalogOf, dropStores, makeStore, seedStoreFixtures } from "./test-stores";

afterAll(dropStores);

describe("location names for racks in runs", () => {
  it("says the run and the rack's own name, the run and place, or just the loose rack's name", async () => {
    const store = await makeStore("loc-runs");
    const { categoryId } = await seedStoreFixtures(store);
    const runId = randomUUID();
    await db.insert(frameRuns).values({ id: runId, storeId: store, name: "Back wall run" });
    const place = async (name: string | null, run: { runIndex: number } | null) => {
      const id = randomUUID();
      await db.insert(fixtures).values({
        id, storeId: store, type: "frame_rack", name, x: 100 + (run?.runIndex ?? 9) * 60, y: 100, width: 48, depth: 24, height: 72,
        runId: run ? runId : null, runIndex: run?.runIndex ?? null,
      });
      const faceId = randomUUID();
      await db.insert(fixtureFaces).values({ id: faceId, storeId: store, fixtureId: id, side: "front", columns: 4, rows: 2 });
      const catalogId = await catalogOf(store);
      const [product] = await db.insert(products).values({ catalogId, name: `P${faceId.slice(0, 4)}`, categoryId, color: "Black" }).returning({ id: products.id });
      await db.insert(storeProducts).values({ storeId: store, catalogId, productId: product.id });
      await db.insert(productLocations).values({ storeId: store, productId: product.id, faceId, presentation: "folded", col: 0, row: 0, colSpan: 1, rowSpan: 1 });
      return product.id;
    };
    const named = await place("Rack 3", { runIndex: 0 });
    const unnamed = await place(null, { runIndex: 1 });
    const loose = await place("Cash rack", null);
    const labels = await locationsFor(store, [named, unnamed, loose]);
    const label = (id: string) => labels.find((l) => l.productId === id)!.label;
    expect(label(named)).toMatch(/^Back wall run · Rack 3\b/);
    expect(label(unnamed)).toMatch(/^Back wall run · 2\b/);
    expect(label(loose)).toMatch(/^Cash rack\b/);
  });
});
