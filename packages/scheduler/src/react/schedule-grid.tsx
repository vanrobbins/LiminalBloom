"use client";

// The day grid (spec §6.3): people down the side, times across the top, blocks placed with grid-row/grid-column.
// The app opens its sheets through the callbacks; editors get buttons on empty arrived cells, names and times,
// readers get blocks only. Whole string class names, hue colours through custom properties (colors.ts).

import { Plus } from "lucide-react";

import { Tooltip } from "@liminal-bloom/ui/tooltip";

import { hasArrived, placeBlocks } from "../grid";
import type { Category, Day, Person, Slot } from "../model";
import { formatMinutes, formatRange } from "../time";
import { BlockChip } from "./block-chip";

export type ScheduleGridProps = {
  day: Day;
  categories: Category[];
  canEdit: boolean;
  onOpenBlock: (blockId: string) => void;
  onAddBlock?: (personId: string, slotId: string) => void;
  onOpenPerson?: (personId: string) => void;
  onOpenTime?: (slotId: string) => void;
  onAddPerson?: () => void;
  onAddTime?: () => void;
};

const HATCH = "bg-[repeating-linear-gradient(135deg,var(--line)_0_1px,transparent_1px_8px)]";
const STICKY_NAME = "sticky left-0 z-10 bg-surface";
const HEAD = "sticky top-0 z-20 bg-surface";
const TILE = "min-h-11 border-b border-line-subtle";

function PersonHead({ person, row, canEdit, onOpen }: { person: Person; row: number; canEdit: boolean; onOpen?: (id: string) => void }) {
  const text = (
    <>
      <span className="block truncate font-medium">{person.name}</span>
      {person.roleLabel ? <span className="block truncate text-xs text-ink-muted">{person.roleLabel}</span> : null}
      {person.arrivesAt !== null ? <span className="block truncate text-xs text-ink-muted">Arrives {formatMinutes(person.arrivesAt)}</span> : null}
    </>
  );
  const cls = `${STICKY_NAME} ${TILE} px-2 py-1 text-left text-sm`;
  return canEdit && onOpen ? (
    <button type="button" onClick={() => onOpen(person.id)} className={`${cls} focus-visible:outline-2 focus-visible:outline-ink`} style={{ gridRow: row, gridColumn: 1 }}>
      {text}
    </button>
  ) : (
    <div className={cls} style={{ gridRow: row, gridColumn: 1 }}>{text}</div>
  );
}

function TimeHead({ slot, col, canEdit, onOpen }: { slot: Slot; col: number; canEdit: boolean; onOpen?: (id: string) => void }) {
  const cls = `${HEAD} min-h-11 border-b border-line px-2 py-1 text-sm whitespace-nowrap tabular-nums`;
  const style = { gridRow: 1, gridColumn: col };
  return canEdit && onOpen ? (
    <button type="button" onClick={() => onOpen(slot.id)} className={`${cls} focus-visible:outline-2 focus-visible:outline-ink`} style={style}>
      {formatRange(slot.startsAt, slot.endsAt)}
    </button>
  ) : (
    <div className={cls} style={style}>{formatRange(slot.startsAt, slot.endsAt)}</div>
  );
}

export function ScheduleGrid({ day, categories, canEdit, onOpenBlock, onAddBlock, onOpenPerson, onOpenTime, onAddPerson, onAddTime }: ScheduleGridProps) {
  const placements = placeBlocks(day);
  const covered = new Set<string>();
  for (const p of placements)
    for (let r = p.row; r < p.row + p.rowSpan; r++) for (let c = p.col; c < p.col + p.colSpan; c++) covered.add(`${r}:${c}`);
  const blocks = new Map(day.blocks.map((b) => [b.id, b]));
  const names = new Map(day.people.map((p) => [p.id, p.name]));
  const cats = new Map(categories.map((c) => [c.id, c]));
  const slotCols = day.slots.length;
  const template = `minmax(120px,max-content) repeat(${slotCols}, minmax(120px,1fr))${canEdit && onAddTime ? " 44px" : ""}`;

  return (
    <div className="overflow-auto rounded border border-line bg-surface">
      <div role="group" aria-label="Schedule" className="grid min-w-max" style={{ gridTemplateColumns: template }}>
        <div className={`${HEAD} ${STICKY_NAME} z-30 min-h-11 border-b border-line px-2 py-1 text-sm font-medium`} style={{ gridRow: 1, gridColumn: 1 }}>
          People
        </div>
        {day.slots.map((slot, i) => (
          <TimeHead key={slot.id} slot={slot} col={i + 2} canEdit={canEdit} onOpen={onOpenTime} />
        ))}
        {canEdit && onAddTime ? (
          <Tooltip label="Add time">
            <button type="button" aria-label="Add time" onClick={onAddTime} className={`${HEAD} flex min-h-11 items-center justify-center border-b border-line`} style={{ gridRow: 1, gridColumn: slotCols + 2 }}>
              <Plus aria-hidden className="size-5" />
            </button>
          </Tooltip>
        ) : null}

        {day.people.map((person, r) => (
          <PersonHead key={person.id} person={person} row={r + 2} canEdit={canEdit} onOpen={onOpenPerson} />
        ))}

        {day.people.flatMap((person, r) =>
          day.slots.map((slot, c) => {
            if (covered.has(`${r + 1}:${c + 1}`)) return null;
            const style = { gridRow: r + 2, gridColumn: c + 2 };
            if (!hasArrived(person, slot))
              return (
                <div key={`${person.id}:${slot.id}`} className={`${TILE} ${HATCH}`} style={style}>
                  <span className="sr-only">{person.name} at {formatMinutes(slot.startsAt)}: Not in yet</span>
                </div>
              );
            if (!canEdit || !onAddBlock) return <div key={`${person.id}:${slot.id}`} className={TILE} style={style} />;
            const name = `Add block for ${person.name} at ${formatMinutes(slot.startsAt)}`;
            return (
              <Tooltip key={`${person.id}:${slot.id}`} label={name}>
                <button
                  type="button"
                  aria-label={name}
                  onClick={() => onAddBlock(person.id, slot.id)}
                  className={`${TILE} flex items-center justify-center text-ink-muted focus-visible:outline-2 focus-visible:outline-ink`}
                  style={style}
                />
              </Tooltip>
            );
          }),
        )}

        {placements.map((p, i) => {
          const block = blocks.get(p.blockId);
          if (!block) return null;
          const cat = block.categoryId ? cats.get(block.categoryId) : undefined;
          const who = p.personIds.map((id) => names.get(id)).join(", ");
          const also = p.alsoIds.length > 0 ? ` Also: ${p.alsoIds.map((id) => names.get(id)).join(", ")}.` : "";
          const start = day.slots[p.col - 1];
          const end = day.slots[p.col + p.colSpan - 2];
          const count = day.links.filter((l) => l.blockId === block.id).length;
          return (
            <BlockChip
              key={`${block.id}:${i}`}
              label={block.label}
              hue={cat ? cat.hue : null}
              categoryName={p.colSpan >= 2 ? (cat?.name ?? null) : null}
              taskCount={count}
              accessibleName={`${block.label}, ${formatRange(start.startsAt, end.endsAt)}, ${who}.${also}`}
              onClick={() => onOpenBlock(block.id)}
              className="m-0.5"
              style={{ gridRow: `${p.row + 1} / span ${p.rowSpan}`, gridColumn: `${p.col + 1} / span ${p.colSpan}` }}
            />
          );
        })}

        {canEdit && onAddPerson ? (
          <button type="button" onClick={onAddPerson} className={`${STICKY_NAME} ${TILE} flex items-center gap-2 px-2 text-sm`} style={{ gridRow: day.people.length + 2, gridColumn: 1 }}>
            <Plus aria-hidden className="size-4" />
            Add person
          </button>
        ) : null}
      </div>
    </div>
  );
}
