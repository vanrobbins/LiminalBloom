// Every bound and interaction number the map uses, in one place, so the
// editor, the validator, the Zod schema and the server can never disagree
// (docs/superpowers/specs/2026-09-30-store-map-design.md §5–7). Lengths are
// whole inches.

import { MAX_COLUMNS, MAX_ROWS } from "@/lib/feet";

/** The drawing area: 1,000 ft square. */
export const MAX_COORD = 12_000;
export const MAX_CORNERS = 64;

export const MIN_OUTLINE_EDGE = 12;
export const MIN_ZONE_EDGE = 6;
/** 4 sq ft. */
export const MIN_ZONE_AREA = 576;

export const MIN_FIXTURE_SIZE = 12;
export const MAX_FIXTURE_SIZE = 600;
/** A fixture's height, inches (fixtures.height check, migration 0022). */
export const MIN_FIXTURE_HEIGHT = 6;
export const MAX_FIXTURE_HEIGHT = 144;

/** A curve's limit at the longest bay: a half circle of 50 ft (curved wall bays spec §2). */
export const MAX_CURVE = 190;
/** The inner edge of a curved bay keeps this radius, so the band never folds over. */
export const MIN_CURVE_RADIUS = 6;
/** Dragged this close to straight, a bay goes straight. */
export const CURVE_SNAP = 3;

export const MIN_ENTRANCE_WIDTH = 36;
export const MAX_ENTRANCE_WIDTH = 240;
export const DEFAULT_ENTRANCE_WIDTH = 72;

/** How far a new lower table reaches out from its upper table. */
export const DEFAULT_LOWER_DEPTH = 24;

/** A face's grid: half-foot columns, up to 24 ft; up to 24 rows (DECISIONS 10-12). */
export const MAX_GRID_COLUMNS = MAX_COLUMNS;
export const MAX_GRID_ROWS = MAX_ROWS;
export const MAX_NAME = 60;
export const MAX_CHANGES_PER_SAVE = 500;

/** The grid that free movement snaps to. */
export const GRID_STEP = 6;
/** Snapping reaches this far on screen, so it feels the same at every zoom. */
export const SNAP_PX = 12;
export const ROTATION_STEP = 15;

/**
 * Rotated corners are not whole numbers. Shapes closer than this are
 * touching, not overlapping. The one tolerance for rotated shapes (spec §4).
 */
export const ROTATED_EPSILON = 1 / 64;

/** First-time setup: a store is 10 ft to 1,000 ft on each side. */
export const MIN_STORE_SIDE = 120;
export const MAX_STORE_SIDE = 12_000;
