// What a draft's grid draws beyond its tiles (Part 2 spec §4 "Look"; 0.7.0.5): half-foot
// guides and a feet ruler on each face, faint while a draft is edited and at full
// strength while a tile is dragged (the grid mounts them only for a draft, never in
// the published view or a past version); and, only while dragging, the snapped spot the tile will land on
// (dashed; brick when it can't go there), and a chip saying where that is in
// words, or why not (with a warning icon). Visual only: the screen's live region speaks moves.

import { AlertTriangle } from "lucide-react";

import { COLUMNS_PER_FOOT } from "@/lib/feet";
import type { GridLayout, Rect } from "@/lib/planograms/set-grid";

import { at, atRow, placed } from "./grid-units";

export function DragGuides({ layout, dragging }: { layout: GridLayout; dragging: boolean }) {
  // A labelled block's name sits where the ruler's 0 would: its edge is 0 without saying so (a single face keeps its 0).
  const first = layout.blocks.length > 1 ? 1 : 0;
  return (
    <>
      {layout.blocks.map((b) => (
        <div
          key={b.faceId}
          aria-hidden="true"
          data-guides={dragging ? "dragging" : "rest"}
          className="pointer-events-none absolute"
          style={{
            left: at(b.x),
            top: atRow(b.y),
            width: at(b.width),
            height: atRow(b.height),
            backgroundImage: `repeating-linear-gradient(${b.turned ? "to bottom" : "to right"}, var(${dragging ? "--color-line" : "--color-line-subtle"}) 0 1px, transparent 1px var(--cell))`,
          }}
        >
          {b.turned
            ? null
            : Array.from({ length: Math.floor(b.columns / COLUMNS_PER_FOOT) + 1 - first }, (_, i) => i + first).map((ft) => (
                <span key={ft} className="absolute -top-px -translate-x-1/2 -translate-y-full text-xs text-ink-muted tabular-nums" style={{ left: at(ft * COLUMNS_PER_FOOT) }}>
                  {ft}
                </span>
              ))}
        </div>
      ))}
    </>
  );
}

export function DropGhost({ rect, invalid }: { rect: Rect; invalid: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-drop-ghost
      data-invalid={invalid ? "" : undefined}
      className="pointer-events-none absolute rounded-md border-2 border-dashed border-ink data-invalid:border-danger"
      style={placed(rect)}
    />
  );
}

export function DragChip({ rect, text, invalid }: { rect: Rect; text: string; invalid: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-drag-chip
      data-invalid={invalid ? "" : undefined}
      className="pointer-events-none absolute z-30 inline-flex -translate-y-full items-center gap-1 rounded border border-ink bg-ink px-2 py-0.5 text-xs whitespace-nowrap text-surface data-invalid:border-danger data-invalid:bg-danger-tint data-invalid:text-danger"
      style={{ left: at(rect.x), top: `calc(${atRow(rect.y)} - 2px)` }}
    >
      {/* A refusal is words and an icon, never colour alone. */}
      {invalid ? <AlertTriangle aria-hidden="true" strokeWidth={2} className="size-3" /> : null}
      {text}
    </span>
  );
}
