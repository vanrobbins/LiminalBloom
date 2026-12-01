// Migration 0022 against the dev database: the checks it adds and the overlap mapping, whose statements are read from the file.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { fixtureFaces, fixtures, frameRuns, planogramPlacements, planograms, productCategories, productLocations, products, storeProducts } from "@/db/schema";
import { catalogOf, dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
});

const table = (storeId: string, over: Partial<typeof fixtures.$inferInsert> = {}) =>
  ({ id: randomUUID(), storeId, type: "table", name: "T", x: 100, y: 100, width: 72, depth: 36, ...over }) as typeof fixtures.$inferInsert;

/** Postgres reports a refused row with the constraint's name in the error or its cause. */
const refusedBy = async (constraint: string, run: () => Promise<unknown>) => {
  const error = await run().then(
    () => null,
    (e: unknown) => e as { message?: string; cause?: { message?: string; constraint?: string } },
  );
  expect(error, `expected ${constraint} to refuse the row`).not.toBeNull();
  expect(`${error?.message} ${error?.cause?.message} ${error?.cause?.constraint}`).toContain(constraint);
};

describe("fixtures", () => {
  it("allows a table without a height and refuses a rack, frame rack or wall bay without one", async () => {
    const store = await makeStore("l22-height");
    await db.insert(fixtures).values(table(store));
    await db.insert(fixtures).values(table(store, { type: "rack", height: 54 }));
    for (const type of ["rack", "frame_rack", "wall_bay"] as const) {
      await refusedBy("fixtures_height_required", () => db.insert(fixtures).values(table(store, { type })));
    }
    await refusedBy("fixtures_height_range", () => db.insert(fixtures).values(table(store, { height: 5 })));
    await refusedBy("fixtures_height_range", () => db.insert(fixtures).values(table(store, { type: "rack", height: 145 })));
  });

  it("allows a null name only in a run", async () => {
    const store = await makeStore("l22-name");
    const runId = randomUUID();
    await db.insert(frameRuns).values({ id: runId, storeId: store, name: "Back wall" });
    await db.insert(fixtures).values(table(store, { type: "frame_rack", name: null, height: 60, runId, runIndex: 0 }));
    await refusedBy("fixtures_name_in_run", () => db.insert(fixtures).values(table(store, { name: null })));
  });
});

describe("frame runs", () => {
  it("needs a name of 1 to 60 characters once trimmed", async () => {
    const store = await makeStore("l22-run");
    await db.insert(frameRuns).values({ id: randomUUID(), storeId: store, name: "x".repeat(60) });
    for (const name of ["", "   ", "x".repeat(61)]) {
      await refusedBy("frame_runs_name_length", () => db.insert(frameRuns).values({ id: randomUUID(), storeId: store, name }));
    }
    await expect(db.insert(frameRuns).values({ id: randomUUID(), storeId: store, name: null as unknown as string })).rejects.toThrow();
  });
});

describe("products", () => {
  it("allows two products without a style number, refuses a duplicate style whatever its case, and searches brand", async () => {
    const store = await makeStore("l22-style");
    const catalogId = await catalogOf(store);
    const [{ id: categoryId }] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
    const base = { catalogId, categoryId, color: "Black" };
    const [a] = await db.insert(products).values({ ...base, name: "Tee", brand: "Acme" }).returning();
    await db.insert(products).values({ ...base, name: "Tank" });
    await db.insert(products).values({ ...base, name: "Jean", styleNumber: "J-1" });
    await expect(db.insert(products).values({ ...base, name: "Jean 2", styleNumber: "j-1" })).rejects.toThrow();
    expect(a.searchText).toBe("tee acme  black");
    const [b] = await db.insert(products).values({ ...base, name: "Cap", brand: "Zed", styleNumber: "C-9" }).returning();
    expect(b.searchText).toBe("cap zed c-9 black");
    await refusedBy("products_brand_length", () => db.insert(products).values({ ...base, name: "X", brand: "  " }));
    await refusedBy("products_brand_length", () => db.insert(products).values({ ...base, name: "X", brand: "b".repeat(61) }));
  });

  it("gives a category the face-out footprint defaults", async () => {
    const store = await makeStore("l22-cat");
    const [c] = await db.insert(productCategories).values({ catalogId: await catalogOf(store), name: "Tops" }).returning();
    expect([c.sideHungColumns, c.sideHungRows, c.faceOutColumns, c.faceOutRows]).toEqual([2, 3, 4, 3]);
  });
});

describe("the overlap mapping", () => {
  // The statements as migration 0022 runs them, narrowed to one store by an extra condition on the updated row.
  const mapping = (marker: string, store: string) => {
    const statement = readFileSync(resolve("db/migrations/0022_layout_products.sql"), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .find((s) => s.includes(`-- overlap: ${marker}`));
    if (!statement) throw new Error(`The ${marker} overlap mapping is not where this test expects it`);
    return statement.replace(/^(--.*\n)+/, "").replace(/;$/, ` AND a."store_id" = '${store}'`);
  };

  async function setup(label: string) {
    const store = await makeStore(label);
    const catalogId = await catalogOf(store);
    const [c] = await db.insert(productCategories).values({ catalogId, name: "Pants" }).returning({ id: productCategories.id });
    const fixtureId = randomUUID();
    await db.insert(fixtures).values(table(store, { id: fixtureId, type: "rack", height: 54 }));
    const faceId = randomUUID();
    const otherFace = randomUUID();
    await db.insert(fixtureFaces).values([
      { id: faceId, storeId: store, fixtureId, side: "front", columns: 12, rows: 6 },
      { id: otherFace, storeId: store, fixtureId, side: "back", columns: 12, rows: 6 },
    ]);
    const product = async () => {
      const [{ id }] = await db.insert(products).values({ catalogId, categoryId: c.id, name: "P", color: "Black", styleNumber: `S-${randomUUID()}` }).returning({ id: products.id });
      await db.insert(storeProducts).values({ storeId: store, catalogId, productId: id });
      return id;
    };
    return { store, fixtureId, faceId, otherFace, product };
  }

  const cell = (col: number, row = 0, colSpan = 2, rowSpan = 2) => ({ col, row, colSpan, rowSpan });

  it("turns overlapping side-hung placements into face-out and leaves lone, edge-touching, other-face and folded ones", async () => {
    const { store, fixtureId, faceId, otherFace, product } = await setup("l22-ov-pl");
    const [planogram] = await db.insert(planograms).values({ id: randomUUID(), storeId: store, fixtureId }).returning({ id: planograms.id });
    const place = async (name: string, presentation: "side_hung" | "folded", face: string, spans: ReturnType<typeof cell>) =>
      [
        name,
        (
          await db
            .insert(planogramPlacements)
            .values({ id: randomUUID(), storeId: store, planogramId: planogram.id, faceId: face, productId: await product(), presentation, ...spans })
            .returning({ id: planogramPlacements.id })
        )[0].id,
      ] as const;
    const rows = Object.fromEntries([
      await place("overlapA", "side_hung", faceId, cell(0)), // cols 0-1
      await place("overlapB", "side_hung", faceId, cell(1)), // cols 1-2, meets A
      await place("touching", "side_hung", faceId, cell(3)), // cols 3-4, touches B only at an edge
      await place("lone", "side_hung", faceId, cell(8)),
      await place("otherFace", "side_hung", otherFace, cell(0)),
      await place("foldedOver", "folded", faceId, cell(0)),
    ]);

    await db.execute(sql.raw(mapping("placements", store)));

    const got = Object.fromEntries(
      await Promise.all(
        Object.entries(rows).map(async ([k, id]) => [k, (await db.select().from(planogramPlacements).where(eq(planogramPlacements.id, id)))[0].presentation] as const),
      ),
    );
    // Both of the overlapping pair change, though the first update would have cleared the second's overlap.
    expect(got).toEqual({ overlapA: "face_out", overlapB: "face_out", touching: "side_hung", lone: "side_hung", otherFace: "side_hung", foldedOver: "folded" });
  });

  it("does the same for product locations", async () => {
    const { store, faceId, product } = await setup("l22-ov-loc");
    const at = async (presentation: "side_hung" | "folded", spans: ReturnType<typeof cell>) =>
      (await db.insert(productLocations).values({ storeId: store, productId: await product(), presentation, faceId, ...spans }).returning({ id: productLocations.id }))[0].id;
    const a = await at("side_hung", cell(0));
    const b = await at("side_hung", cell(1));
    const lone = await at("side_hung", cell(6));
    const folded = await at("folded", cell(0));

    await db.execute(sql.raw(mapping("locations", store)));

    const read = async (id: string) => (await db.select().from(productLocations).where(eq(productLocations.id, id)))[0].presentation;
    expect([await read(a), await read(b), await read(lone), await read(folded)]).toEqual(["face_out", "face_out", "side_hung", "folded"]);
  });
});
