// Rows drawn to scale (0.7.1c spec §4.2): one y unit is how many cells tall.

import { describe, expect, it } from "vitest";

import { cellAt, combinedBlocks, rowScale, rowUnits, setBlocks, singleBlock, spanRect } from "./set-grid";
import type { PlanogramFace } from "./types";

const face = (over: Partial<PlanogramFace> = {}): PlanogramFace => ({
  faceId: "f", fixtureId: "x", fixtureName: "Wall", fixtureType: "wall_bay", side: "front", setSide: null, label: "Front", columns: 8, rows: 5, fixtureHeight: 84, ...over,
});

describe("rowScale", () => {
  it("is the row's inches over a row's twelve, so a 7 ft bay of 5 levels draws 16.8 in rows", () => {
    expect(rowScale(84, 5)).toBeCloseTo(1.4);
    // A row of 12 in is the old square-cell row.
    expect(rowScale(60, 5)).toBe(1);
    expect(rowScale(54, 3)).toBeCloseTo(1.5);
  });

  it("is 1 with no height, so a fixture without one keeps square cells", () => {
    expect(rowScale(null, 5)).toBe(1);
    expect(rowScale(undefined, 5)).toBe(1);
  });
});

describe("a block's row scale", () => {
  it("comes from a standing face's height and rows, and draws its rows that tall", () => {
    const bay = singleBlock(face()).blocks[0];
    expect(bay.rowScale).toBeCloseTo(1.4);
    expect(bay.height).toBeCloseTo(14);
    expect(singleBlock(face({ fixtureHeight: 72, rows: 3 })).blocks[0].rowScale).toBe(2);
  });

  it("is absent for a top face, a face with no height, and a 12 in row", () => {
    expect(singleBlock(face({ side: "top", fixtureType: "table" })).blocks[0].rowScale).toBeUndefined();
    expect(singleBlock(face({ fixtureHeight: null })).blocks[0].rowScale).toBeUndefined();
    expect(singleBlock(face({ fixtureHeight: 60 })).blocks[0].rowScale).toBeUndefined();
    expect(singleBlock(face({ fixtureHeight: 60 })).rowFloor).toBeUndefined();
  });

  it("is never set on a table set, whose faces are all tops", () => {
    const top = (faceId: string, setSide: PlanogramFace["setSide"]) => face({ faceId, side: "top", fixtureType: "table", setSide, fixtureHeight: 30, rows: 3 });
    expect(setBlocks([top("u", null), top("f", "front")]).rowFloor).toBeUndefined();
  });

  it("scales one rail row of a 10 ft rack to ten old rows", () => {
    const rack = (faceId: string) => face({ faceId, fixtureType: "frame_rack", rows: 1, columns: 8, fixtureHeight: 120 });
    const grid = combinedBlocks({ isRun: true, faces: [rack("a"), rack("b")] });
    expect(grid.blocks.map((b) => b.height)).toEqual([20, 20]);
    expect(grid.rowFloor).toBe(10);
  });
});

// Only wall bays can differ: a frame rack has one rail, so one row (validate-fixtures.ts), and its run shares one scale.
describe("a run of wall bays with different level counts (F-P1)", () => {
  const bay = (faceId: string, rows: number) => face({ faceId, fixtureType: "wall_bay", rows, columns: 8, fixtureHeight: 84 });
  const run = () => combinedBlocks({ isRun: true, faces: [bay("a", 4), bay("b", 5)] });

  it("draws both bays the same height, each on its own row height (21 in and 16.8 in)", () => {
    const [four, five] = run().blocks;
    expect(four.height).toBeCloseTo(14);
    expect(five.height).toBeCloseTo(14);
    expect(rowUnits(four) * 6).toBeCloseTo(21);
    expect(rowUnits(five) * 6).toBeCloseTo(16.8);
    expect(run().height).toBeCloseTo(14);
  });

  it("round-trips every row of both bays through spanRect and cellAt", () => {
    const grid = run();
    for (const b of grid.blocks) {
      for (let row = 0; row < b.rows; row++) {
        const r = spanRect(b, { col: 2, row, colSpan: 1, rowSpan: 1 });
        expect(r.height).toBeCloseTo(rowUnits(b));
        expect(cellAt(grid.blocks, r.x + r.width / 2, r.y + r.height / 2)).toEqual({ faceId: b.faceId, col: 2, row });
      }
    }
  });

  it("keeps the smallest scale as the grid's floor", () => {
    expect(run().rowFloor).toBeCloseTo(1.4);
  });
});
