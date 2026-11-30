// Two saves at the same moment against the dev database. The planogram's version guard would refuse the second
// even for a different product, so saveChange runs a save again when that guard alone tripped (write-core.ts):
// different products both land, the same placement still refuses, and a rule the fresh draft breaks still refuses.
// The race is forced: a barrier holds each save's first read of the draft until both have read it.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { planograms } from "@/db/schema";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";

import { addProduct } from "./test-planograms";

const gate = vi.hoisted(() => ({ reads: 0, holding: 0, arrived: 0, open: () => {}, opened: Promise.resolve() }));
vi.mock("./queries", async (original) => {
  const real = await original<typeof import("./queries")>();
  return {
    ...real,
    loadPlanogram: async (...args: Parameters<typeof real.loadPlanogram>) => {
      const read = await real.loadPlanogram(...args);
      gate.reads += 1;
      if (gate.holding > 0) {
        gate.holding -= 1;
        gate.arrived += 1;
        if (gate.arrived === 2) gate.open();
        await gate.opened;
      }
      return read;
    },
  };
});

const { draftState } = await import("./queries");
const { saveChange, startDraft } = await import("./write");

afterAll(dropStores);

/** Hold the next two reads of a draft until both are in, so both saves start from the same version. */
function bothReadFirst() {
  gate.holding = 2;
  gate.reads = 0;
  gate.arrived = 0;
  gate.opened = new Promise<void>((resolve) => (gate.open = resolve));
}

/** A draft holding High-Rise Pant (A1-B2) and a Pocket Tee (D1-E2) on Front table 1. */
async function setUp(label: string) {
  const store = await makeStore(label);
  const f = await seedStoreFixtures(store);
  const tee = await addProduct(store, f.categoryId, "Pocket Tee");
  await startDraft(store, f.fixtureId, null);
  await saveChange(store, f.fixtureId, {
    kind: "add",
    productId: tee,
    fields: { faceId: f.faceId, presentation: "folded", col: 3, row: 0, colSpan: 2, rowSpan: 2, pieceCount: 4 },
  });
  const placements = (await draftState(store, f.fixtureId))?.placements ?? [];
  const pant = placements.find((p) => p.productId === f.productId);
  const teeRow = placements.find((p) => p.productId === tee);
  if (!pant || !teeRow) throw new Error("setup");
  const version = async () => (await db.select().from(planograms).where(eq(planograms.fixtureId, f.fixtureId)))[0].version;
  return { store, f, pant, teeRow, version };
}

describe("two saves at the same moment", () => {
  it("to different placements both land", async () => {
    const { store, f, pant, teeRow, version } = await setUp("pg-race-different");
    const before = await version();
    bothReadFirst();
    const results = await Promise.all([
      saveChange(store, f.fixtureId, { kind: "update", id: pant.id, version: pant.version, fields: { ...pant, row: 2, rowSpan: 1 } }),
      saveChange(store, f.fixtureId, { kind: "update", id: teeRow.id, version: teeRow.version, fields: { ...teeRow, pieceCount: 9 } }),
    ]);
    expect(results).toEqual([{ status: "saved" }, { status: "saved" }]);
    const after = (await draftState(store, f.fixtureId))?.placements ?? [];
    expect(after.find((p) => p.id === pant.id)).toMatchObject({ row: 2, rowSpan: 1 });
    expect(after.find((p) => p.id === teeRow.id)).toMatchObject({ pieceCount: 9 });
    expect(await version()).toBe(before + 2);
  });

  it("to the same placement: one lands, the other is refused", async () => {
    const { store, f, pant, version } = await setUp("pg-race-same");
    const before = await version();
    bothReadFirst();
    const results = await Promise.all([
      saveChange(store, f.fixtureId, { kind: "update", id: pant.id, version: pant.version, fields: { ...pant, pieceCount: 3 } }),
      saveChange(store, f.fixtureId, { kind: "update", id: pant.id, version: pant.version, fields: { ...pant, pieceCount: 5 } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["conflict", "saved"]);
    expect(await version()).toBe(before + 1);
    // Two first reads, then one re-run for the loser (the planogram guard); its placement clash is final, not run again.
    expect(gate.reads).toBe(3);
  });

  it("into the same cells: one lands, the retry meets the fresh draft and is refused", async () => {
    const { store, f, pant, teeRow } = await setUp("pg-race-overlap");
    bothReadFirst();
    const results = await Promise.all([
      saveChange(store, f.fixtureId, { kind: "update", id: pant.id, version: pant.version, fields: { ...pant, col: 4 } }),
      saveChange(store, f.fixtureId, { kind: "update", id: teeRow.id, version: teeRow.version, fields: { ...teeRow, col: 4 } }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["invalid", "saved"]);
    const after = (await draftState(store, f.fixtureId))?.placements ?? [];
    expect(after.filter((p) => p.col === 4)).toHaveLength(1);
  });
});
