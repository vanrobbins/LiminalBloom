import { describe, expect, it } from "vitest";

import { at, atRow, MIN_ROW_REM, placed, rowUnit, widenHit } from "./grid-units";

describe("the grid's y unit", () => {
  it("atRow draws on --row, never --cell", () => {
    expect(atRow(3)).toBe("calc(var(--row) * 3)");
    expect(at(3)).toBe("calc(var(--cell) * 3)");
  });

  it("is a cell on a grid with no scaled block", () => {
    expect(rowUnit()).toBe("var(--cell)");
  });

  it("is a cell, floored so the smallest row (ROW_UNITS cells of the smallest scale) never draws under 1.25 rem", () => {
    expect(rowUnit(1.25)).toBe("max(0.5rem, var(--cell))");
    expect(rowUnit(1)).toBe("max(0.625rem, var(--cell))");
    expect(MIN_ROW_REM).toBe(1.25);
  });

  it("places a tile's top and height on rows and its left and width on cells", () => {
    expect(placed({ x: 1, y: 2, width: 3, height: 4 })).toEqual({
      left: "calc(calc(var(--cell) * 1) + 1px)",
      top: "calc(calc(var(--row) * 2) + 1px)",
      width: "calc(calc(var(--cell) * 3) - 2px)",
      height: "calc(calc(var(--row) * 4) - 2px)",
    });
  });
});

describe("a narrow tile's tap target", () => {
  it("reaches out to 44 px: the padding box (the tile less its 1 px border) grows by half the gap to 44 px on each side (a 1 ft tile is 38 px)", () => {
    expect(widenHit({ x: 0, y: 0, width: 2, height: 2 })).toEqual({ "--hit": "max(0px, calc((48px - calc(var(--cell) * 2)) / 2))" });
  });
});
