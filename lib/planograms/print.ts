// What the printable planogram says (0.7.6 spec §6.1): the header line by source, the product key's rows in reading
// order, the print width of a face, the zone print's lines. Plain data in, plain data out: the print pages and the
// public share page use the same words.

import { PRESENTATION_LABEL } from "@/lib/products/footprint";
import { locationDetail, locationLabel } from "@/lib/products/location-label";
import { readCells } from "@/lib/products/location-words";

import { spotKey } from "./adjust";
import type { GridLayout } from "./set-grid";
import type { PlacementView, PlanogramFace, PlanogramScope, ProductLook, SnapshotEntry } from "./types";

/** Where the printed planogram comes from: the floor, a past version, or the draft. */
export type PrintSource = { kind: "published"; version: number; publishedAt: string } | { kind: "past"; version: number } | { kind: "draft" };

/** A zone print stops here and says so (keeps one page load bounded). */
export const ZONE_PRINT_CAP = 20;

/** A face prints at most this wide (letter landscape, 0.4 in margins), and the grid keeps its shape under it. */
export const PRINT_WIDTH_IN = 10;
/** The tallest a grid prints, so a face with its heading and the start of its key fits one page. */
const PRINT_HEIGHT_IN = 5.4;

function day(instant: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: zone }).format(instant);
}

/** "Version 4 · published Nov 28", "Version 2 · past version", "Draft · not on the floor yet". */
export function sourceLine(source: PrintSource, zone: string): string {
  if (source.kind === "draft") return "Draft · not on the floor yet";
  if (source.kind === "past") return `Version ${source.version} · past version`;
  return `Version ${source.version} · published ${day(new Date(source.publishedAt), zone)}`;
}

/** "Includes Quick Adjust from Nov 30", or null when no adjustment is applied. */
export function adjustmentLine(at: string | null, zone: string): string | null {
  return at ? `Includes Quick Adjust from ${day(new Date(at), zone)}` : null;
}

/** "Due Dec 12" from a plain calendar date (never converted). */
export function dueLine(dueDate: string | null): string | null {
  if (!dueDate) return null;
  const [y, m, d] = dueDate.split("-").map(Number);
  return `Due ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)))}`;
}

/** "Printed Dec 1, 2026 · liminalbloom.app", the date in store time. */
export function printedLine(now: Date, zone: string): string {
  return `Printed ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: zone }).format(now)} · liminalbloom.app`;
}

/** The line that names planograms left off a zone print, or null. */
export function unpublishedLine(names: readonly string[]): string | null {
  return names.length === 0 ? null : `Not published yet: ${names.join(", ")}`;
}

export const emptyZoneLine = (zoneName: string) => `Nothing in ${zoneName} is published yet.`;
export const capLine = (shown: number, total: number) => `Showing the first ${shown} of ${total} planograms.`;

/** The draft's rows in the shape a version has, so one drawing serves both (names are the draft's own). */
export function draftEntries(placements: readonly PlacementView[], scope: PlanogramScope): SnapshotEntry[] {
  return placements.flatMap((p) => {
    const face = scope.faces.find((f) => f.faceId === p.faceId);
    if (!face) return [];
    return [{ faceId: p.faceId, faceLabel: face.label, side: face.side, fixtureId: face.fixtureId, fixtureName: face.fixtureName, productId: p.productId, productName: p.productName, styleNumber: p.styleNumber, brand: p.brand, presentation: p.presentation, col: p.col, row: p.row, colSpan: p.colSpan, rowSpan: p.rowSpan, pieceCount: p.pieceCount, depth: p.depth }];
  });
}

/** How wide a grid prints, in inches: full width, narrowed when it would be taller than a page. */
export function printWidthInches(layout: Pick<GridLayout, "width" | "height" | "rowScale">): number {
  if (layout.width <= 0 || layout.height <= 0) return PRINT_WIDTH_IN;
  const aspect = layout.width / (layout.height * (layout.rowScale ?? 1));
  return Math.round(Math.min(PRINT_WIDTH_IN, PRINT_HEIGHT_IN * aspect) * 100) / 100;
}

export type KeyRow = {
  cell: string;
  /** The exact spot, for the line under the cell ("2–4 ft from left · level 1 of 3"). */
  detail: string;
  product: string;
  style: string;
  presentation: string;
  pieces: number;
  adjusted: boolean;
  soldOut: boolean;
};

/**
 * The product key for one printed unit (a face, or a set's or run's faces together): row then column, nearer the
 * front first when hung products share a spot. `replaced` holds spot keys a published Quick Adjust put a product on;
 * `marks` turns sold-out marking on (the published view only).
 */
export function keyRows(entries: readonly SnapshotEntry[], faces: readonly PlanogramFace[], looks: Readonly<Record<string, ProductLook>>, replaced: ReadonlySet<string> = new Set(), marks = false): KeyRow[] {
  const order = new Map(faces.map((f, i) => [f.faceId, i]));
  return entries
    .filter((e) => order.has(e.faceId))
    .sort((a, b) => order.get(a.faceId)! - order.get(b.faceId)! || a.row - b.row || a.col - b.col || (a.depth ?? 0) - (b.depth ?? 0) || a.productName.localeCompare(b.productName))
    .map((e) => {
      const face = faces.find((f) => f.faceId === e.faceId)!;
      const spot = { fixtureType: face.fixtureType, side: face.side, columns: face.columns, rows: face.rows, presentation: e.presentation, cells: readCells(e, face) };
      const place = locationLabel({ kind: "floor", fixtureName: "", faceCount: 1, ...spot });
      const look = looks[e.productId];
      return {
        cell: faces.length > 1 ? [face.label, place].filter(Boolean).join(" · ") : place,
        detail: locationDetail({ kind: "floor", fixtureName: "", faceCount: 1, ...spot }),
        product: e.productName,
        style: [e.styleNumber, look?.colorWord].filter(Boolean).join(" · "),
        presentation: PRESENTATION_LABEL[e.presentation],
        pieces: e.pieceCount,
        adjusted: replaced.has(spotKey(e)),
        soldOut: marks && look?.status === "sold_out",
      };
    });
}

/** The print page for what Planogram Detail shows: the published planogram, or the past version on screen. */
/** The print page for what is on screen: a past version, the draft (only for those who may see it), or the floor. */
export const printPath = (fixtureId: string, pastVersion?: number | null, draft?: boolean) =>
  `/print/planograms/${fixtureId}${pastVersion ? `?version=${pastVersion}` : draft ? "?draft" : ""}`;
