// Rows drawn to scale (0.7.1c spec §4.2): one y unit is how many cells tall.

import { describe, expect, it } from "vitest";

import { combinedBlocks, rowScale, setBlocks, singleBlock } from "./set-grid";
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

describe("a grid's row scale", () => {
  it("comes from a standing face's height and rows", () => {
    expect(singleBlock(face()).rowScale).toBeCloseTo(1.4);
    expect(singleBlock(face({ fixtureHeight: 72, rows: 3 })).rowScale).toBe(2);
  });

  it("is absent for a top face, a face with no height, and a 12 in row", () => {
    expect(singleBlock(face({ side: "top", fixtureType: "table" })).rowScale).toBeUndefined();
    expect(singleBlock(face({ fixtureHeight: null })).rowScale).toBeUndefined();
    expect(singleBlock(face({ fixtureHeight: 60 })).rowScale).toBeUndefined();
  });

  it("is never set on a table set, whose faces are all tops", () => {
    const top = (faceId: string, setSide: PlanogramFace["setSide"]) => face({ faceId, side: "top", fixtureType: "table", setSide, fixtureHeight: 30, rows: 3 });
    expect(setBlocks([top("u", null), top("f", "front")]).rowScale).toBeUndefined();
  });

  it("uses the run's shared height across all its racks", () => {
    const rack = (faceId: string) => face({ faceId, fixtureType: "frame_rack", rows: 1, columns: 8, fixtureHeight: 120 });
    const grid = combinedBlocks({ isRun: true, faces: [rack("a"), rack("b")] });
    // One 120 in rail row is ten feet tall: ten old rows' worth.
    expect(grid.rowScale).toBe(10);
    expect(grid.blocks.map((b) => b.height)).toEqual([2, 2]);
  });
});
