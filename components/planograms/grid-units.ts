// Sizes on the planogram grid: one unit is half a foot (set-grid.ts), drawn as
// var(--cell). Shared by the tiles, their handles and the drag guides.

import { ROW_UNITS, type Rect } from "@/lib/planograms/set-grid";

import type { useTileGesture } from "./use-tile-gesture";

export const at = (n: number) => `calc(var(--cell) * ${n})`;
/** Along y: `--row` is one y unit, drawn to scale on a standing face (rowUnit), else the same as `--cell`. */
export const atRow = (n: number) => `calc(var(--row) * ${n})`;

/** The grid's smallest row, as its smallest cell is (planogram-grid.tsx): a row never draws shorter. */
export const MIN_ROW_REM = 1.25;
/** The value of `--row` for a grid whose y unit is `scale` cells tall (set-grid.ts rowScale). */
export const rowUnit = (scale = 1) => (scale === 1 ? "var(--cell)" : `max(${MIN_ROW_REM / ROW_UNITS}rem, calc(var(--cell) * ${scale}))`);

/** A tile sits 1 px inside its space, so neighbours read as separate. */
export const placed = (r: Rect): React.CSSProperties => ({
  left: `calc(${at(r.x)} + 1px)`,
  top: `calc(${atRow(r.y)} + 1px)`,
  width: `calc(${at(r.width)} - 2px)`,
  height: `calc(${atRow(r.height)} - 2px)`,
});

export type Gestures = ReturnType<typeof useTileGesture>;

// A touch on the moving tile is the tile's alone (Review Focus 1).
export const KEEP_TOUCH = {
  onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
  onTouchEnd: (e: React.TouchEvent) => e.stopPropagation(),
};
