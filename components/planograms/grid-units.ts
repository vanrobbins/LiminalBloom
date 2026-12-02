// Sizes on the planogram grid: one unit is half a foot (set-grid.ts), drawn as
// var(--cell). Shared by the tiles, their handles and the drag guides.

import { ROW_UNITS, type Rect } from "@/lib/planograms/set-grid";

import type { useTileGesture } from "./use-tile-gesture";

export const at = (n: number) => `calc(var(--cell) * ${n})`;
/** Along y: `--row` is one y unit, drawn to scale on a standing face (rowUnit), else the same as `--cell`. */
export const atRow = (n: number) => `calc(var(--row) * ${n})`;

/** The grid's smallest row, as its smallest cell is (planogram-grid.tsx): a row never draws shorter. */
export const MIN_ROW_REM = 1.25;
/** The value of `--row`, a y unit: a cell, but never so short that the grid's smallest row (`floor`, set-grid.ts rowFloor; each block's rows are ROW_UNITS × its own scale) draws under MIN_ROW_REM. */
export const rowUnit = (floor?: number) => (floor === undefined ? "var(--cell)" : `max(${MIN_ROW_REM / ROW_UNITS / floor}rem, var(--cell))`);

/** A tile sits 1 px inside its space, so neighbours read as separate. */
export const placed = (r: Rect): React.CSSProperties => ({
  left: `calc(${at(r.x)} + 1px)`,
  top: `calc(${atRow(r.y)} + 1px)`,
  width: `calc(${at(r.width)} - 2px)`,
  height: `calc(${atRow(r.height)} - 2px)`,
});

/** A tile under 44 px wide (a foot is 38 px) reaches out to 44 px with an invisible ::before, so its tap target is 44 px wide: each side by the difference over 2. The tile then stops clipping (grid-tile.tsx). */
export const NARROW_HIT = "overflow-visible before:absolute before:inset-y-0 before:-left-(--hit) before:-right-(--hit) before:content-['']";
export const widenHit = (r: Rect): React.CSSProperties => ({ "--hit": `max(0px, calc((48px - ${at(r.width)}) / 2))` }) as React.CSSProperties;

export type Gestures = ReturnType<typeof useTileGesture>;

// A touch on the moving tile is the tile's alone (Review Focus 1).
export const KEEP_TOUCH = {
  onTouchStart: (e: React.TouchEvent) => e.stopPropagation(),
  onTouchEnd: (e: React.TouchEvent) => e.stopPropagation(),
};
