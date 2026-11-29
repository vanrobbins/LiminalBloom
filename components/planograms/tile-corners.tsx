// The selected tile's two corner discs (0.7.0.5 spec §2.3; moved 11-17, Van): trash
// on the top-right corner, a bigger pencil inside the bottom-right. Each is a 44 px
// `Button icon` above the neighbours; its tap target never shrinks, and the drawn
// disc (28 or 36 px) is centred in it. The trash's target is centred on its
// corner; on a tile under 88 px it sits fully outside, and on any of the drawing
// space's four edges (clipped there) it turns inward, the rule tile-handle.tsx uses.
// The pencil's target sits inside the tile's corner; a tile under 88 px has no
// room, so there it falls back to the trash's rule (outside, inward at an edge).
// Where a disc's target would touch a resize handle, the handle shrinks instead, never under 24 px.
// They follow the tile's layer offset, fade in over 120 ms and out over 90 ms (none
// for a keyboard move or reduced motion), and come after the tile in the tab order:
// tile, trash, pencil.

"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { Edge } from "@/lib/planograms/builder/resize";
import type { Rect } from "@/lib/planograms/set-grid";

import { at, atRow, KEEP_TOUCH } from "./grid-units";
import { handleBox } from "./tile-handle";

const TARGET = 44;
/** Each disc's drawn size; the pencil, the more used, is the bigger one. */
const DISC = { trash: 28, pencil: 36 } as const;
const MIN_TARGET = 24;
type Box = { x: number; y: number; size: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size;
/** Under this many px on either axis the discs go fully outside. */
const ROOMY = 88;
/** --duration-exit (globals.css): how long a leaving disc stays drawn. */
const EXIT_MS = 90;

type Bounds = { width: number; height: number };
type Axis = "in" | "out" | "mid";
// Where the target's top-left sits from its corner, in target sizes, on a side of the tile that is
// low (left, top: outward is negative) or high (right, bottom).
const SIDE: Record<"low" | "high", Record<Axis, number>> = { low: { out: -1, mid: -0.5, in: 0 }, high: { out: 0, mid: -0.5, in: -1 } };
// Trash on the top-right corner, pencil on the bottom-right.
const FROM = {
  trash: { x: SIDE.high, y: SIDE.low },
  pencil: { x: SIDE.high, y: SIDE.high },
} as const;

/** Per axis: inward on the grid's edge, else outside on a small tile, else centred on the corner (trash) or inside it (pencil). */
function placesOf(rect: Rect, bounds: Bounds, cellPx: number, rowPx = cellPx) {
  const small = cellPx > 0 && (rect.width * cellPx < ROOMY || rect.height * rowPx < ROOMY);
  const pick = (atEdge: boolean): Axis => (atEdge ? "in" : small ? "out" : "mid");
  const right = rect.x + rect.width >= bounds.width;
  return {
    trash: { x: pick(right), y: pick(rect.y <= 0) },
    pencil: small ? { x: pick(right), y: pick(rect.y + rect.height >= bounds.height) } : { x: "in" as Axis, y: "in" as Axis },
  };
}

/** The resize handles' target side: 44 px, or the largest even size down to 24 px at which none touches a disc's 44 px target or another handle. */
export function targetSize(rect: Rect, bounds: Bounds, edges: readonly Edge[], cellPx: number, rowPx = cellPx): number {
  if (cellPx <= 0) return TARGET;
  const places = placesOf(rect, bounds, cellPx, rowPx);
  const discs: Box[] = [
    { x: (rect.x + rect.width) * cellPx + FROM.trash.x[places.trash.x] * TARGET, y: rect.y * rowPx + FROM.trash.y[places.trash.y] * TARGET, size: TARGET },
    { x: (rect.x + rect.width) * cellPx + FROM.pencil.x[places.pencil.x] * TARGET, y: (rect.y + rect.height) * rowPx + FROM.pencil.y[places.pencil.y] * TARGET, size: TARGET },
  ];
  for (let size = TARGET; size > MIN_TARGET; size -= 2) {
    const handles = edges.map((edge) => handleBox(edge, rect, bounds, size, cellPx, rowPx));
    if (!handles.some((h, i) => [...discs, ...handles.slice(i + 1)].some((b) => overlaps(h, b)))) return size;
  }
  return MIN_TARGET;
}

/** True while `on`, and for `ms` after it goes off, so a leaving thing can play its exit. */
function useLinger(on: boolean, ms: number): boolean {
  const [lingering, setLingering] = useState(false);
  const [was, setWas] = useState(on);
  if (was !== on) {
    setWas(on);
    setLingering(!on && ms > 0);
  }
  useEffect(() => {
    if (!lingering) return;
    const timer = setTimeout(() => setLingering(false), ms);
    return () => clearTimeout(timer);
  }, [lingering, ms]);
  return on || lingering;
}

type TileCornersProps = {
  name: string;
  rect: Rect;
  bounds: Bounds;
  /** The edges it can be resized from: their handles are what the discs keep clear of. */
  edges: readonly Edge[];
  /** Px a unit; 0 until measured. */
  cellPx: number;
  /** Px a y unit when rows are drawn to scale; absent means `cellPx`. */
  rowPx?: number;
  /** A layered tile is drawn this many px right and up (layers.ts). */
  shift?: number;
  /** Selected, and not being dragged or removed. */
  shown: boolean;
  /** The selection moved by keyboard: no animation (high frequency). */
  instant?: boolean;
  onRemove: () => void;
  onEdit: () => void;
  onEscape: () => void;
};

export function TileCorners({ name, rect, bounds, edges, cellPx, rowPx = cellPx, shift = 0, shown, instant = false, onRemove, onEdit, onEscape }: TileCornersProps) {
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const present = useLinger(shown, instant || reduced ? 0 : EXIT_MS);
  if (!present) return null;
  const size = TARGET;
  const places = placesOf(rect, bounds, cellPx, rowPx);
  const motion = instant ? "" : shown ? "motion-safe:animate-disc-in" : "motion-safe:animate-disc-out";
  const corners = [
    { which: "trash", label: `Remove ${name}`, Icon: Trash2, tone: "text-danger", at: { x: rect.x + rect.width, y: rect.y }, act: onRemove },
    { which: "pencil", label: `Edit ${name}`, Icon: Pencil, tone: "text-ink", at: { x: rect.x + rect.width, y: rect.y + rect.height }, act: onEdit },
  ] as const;
  return (
    <>
      {corners.map(({ which, label, Icon, tone, at: corner, act }) => {
        const place = places[which];
        const fx = FROM[which].x[place.x];
        const fy = FROM[which].y[place.y];
        const disc = DISC[which];
        return (
          <Button
            key={which}
            icon
            variant="ghost"
            aria-label={label}
            data-corner={which}
            data-x={place.x}
            data-y={place.y}
            // Leaving: still drawn for its exit, out of the tab order and the accessibility tree.
            inert={!shown}
            aria-hidden={!shown || undefined}
            onClick={act}
            {...KEEP_TOUCH}
            onKeyDown={(e) => {
              if (e.key === "Escape") onEscape();
            }}
            style={{
              left: `calc(${at(corner.x)} + ${fx * size + shift}px)`,
              top: `calc(${atRow(corner.y)} + ${fy * size - shift}px)`,
              width: size,
              height: size,
              minHeight: size,
              // The animation grows from the tile's corner, which sits at -fx, -fy of the target.
              transformOrigin: `${-fx * 100}% ${-fy * 100}%`,
            }}
            className={`absolute z-30 touch-manipulation ${shown ? "" : "pointer-events-none"} ${motion}`}
          >
            <span
              style={{ width: disc, height: disc }}
              className={`pointer-events-none flex items-center justify-center rounded-full border border-line bg-raised shadow-sm ${tone}`}
            >
              <Icon aria-hidden="true" strokeWidth={1.75} className={which === "pencil" && disc > 28 ? "size-5" : "size-4"} />
            </span>
          </Button>
        );
      })}
    </>
  );
}
