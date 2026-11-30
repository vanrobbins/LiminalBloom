// Other people's selection and drag on a draft's grid (0.7.2b spec 4.3): a thin outline in their colour with their
// initials at the corner on the tile they selected, and a dashed ghost where their drag would land. Visual only:
// aria-hidden, no pointer events, never in the tab order (the "Also here" row names who is here). A mark on a
// placement this device doesn't hold is ignored.

import { peerColour, type PeerMark } from "@/lib/presence/marks";
import { spanRect, type GridLayout } from "@/lib/planograms/set-grid";

import type { GridItem } from "./grid-items";
import { placed } from "./grid-units";

const colour = (userId: string) => `var(--peer-${peerColour(userId)})`;

function Tag({ mark, index }: { mark: PeerMark; index: number }) {
  return (
    <span
      className="absolute -top-2 rounded px-1 text-[10px] leading-4 font-medium whitespace-nowrap text-surface"
      style={{ left: `${index * 1.75}rem`, background: colour(mark.userId) }}
    >
      {mark.initials}
    </span>
  );
}

export function PeerMarks({ marks, items, layout }: { marks: readonly PeerMark[]; items: readonly GridItem[]; layout: GridLayout }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const blockOf = (faceId: string) => layout.blocks.find((b) => b.faceId === faceId);
  // Everyone who selected the same tile shares its box, each tag beside the last.
  const selected = new Map<string, PeerMark[]>();
  for (const m of marks) {
    if (m.selection === undefined || !byId.has(m.selection)) continue;
    selected.set(m.selection, [...(selected.get(m.selection) ?? []), m]);
  }
  return (
    <div aria-hidden="true" className="pointer-events-none">
      {[...selected].map(([id, who]) => {
        const item = byId.get(id);
        const block = item && blockOf(item.faceId);
        if (!item || !block) return null;
        return (
          <div key={id} data-peer-selection={id} className="pointer-events-none absolute z-20" style={placed(spanRect(block, item))}>
            {who.map((m, i) => (
              <span key={m.key} data-peer={m.userId} className="pointer-events-none absolute rounded-md border-2" style={{ inset: `${i * 3}px`, borderColor: colour(m.userId) }} />
            ))}
            {who.map((m, i) => (
              <Tag key={m.key} mark={m} index={i} />
            ))}
          </div>
        );
      })}
      {marks.map((m) => {
        const item = m.drag ? byId.get(m.drag.placementId) : undefined;
        const block = item && m.drag ? blockOf(m.drag.faceId ?? item.faceId) : undefined;
        if (!item || !block || !m.drag) return null;
        return (
          <div key={m.key} data-peer-ghost={m.userId} className="pointer-events-none absolute z-20 rounded-md border-2 border-dashed" style={{ ...placed(spanRect(block, m.drag)), borderColor: colour(m.userId) }}>
            <Tag mark={m} index={0} />
          </div>
        );
      })}
    </div>
  );
}
