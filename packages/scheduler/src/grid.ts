// Pure layout for the day grid (spec §6.3): which people and times a block covers, and which cells it fills.
// Rows are people in position order; columns are times in start order (gaps between times are not columns).

import type { Block, Day, Person, Slot } from "./model";
import { formatMinutes } from "./time";

export type Extent = { from: number; to: number };
export type Placement = {
  blockId: string;
  /** 1-based grid row and column. */
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  /** Who this piece shows, and who else the block holds ("Also: Sam, Jo"). */
  personIds: string[];
  alsoIds: string[];
};
export type Cover = { blockId: string; from: number; to: number; wholeTeam: boolean };

export function slotIndexes(day: Pick<Day, "slots">): Map<string, number> {
  return new Map(day.slots.map((slot, i) => [slot.id, i]));
}

export function hasArrived(person: Person, slot: Slot): boolean {
  return person.arrivesAt === null || person.arrivesAt <= slot.startsAt;
}

/** The first and last time index a block covers, or null when its start time or length doesn't fit the day. */
export function blockExtent(day: Day, block: Block): Extent | null {
  const from = day.slots.findIndex((slot) => slot.id === block.startSlotId);
  if (from < 0 || block.span < 1 || from + block.span > day.slots.length) return null;
  return { from, to: from + block.span - 1 };
}

/** Who a block holds: its named people, or for a whole-team block everyone arrived by its start. */
export function blockPeople(day: Day, block: Block): Person[] {
  if (!block.wholeTeam) return day.people.filter((p) => block.personIds.includes(p.id));
  const start = day.slots.find((slot) => slot.id === block.startSlotId);
  return start ? day.people.filter((p) => hasArrived(p, start)) : [];
}

/** Every block's time range per person (whole-team blocks count for everyone arrived by their start). */
export function covers(day: Day, ignoreBlockId?: string): Map<string, Cover[]> {
  const out = new Map<string, Cover[]>();
  for (const block of day.blocks) {
    const extent = blockExtent(day, block);
    if (!extent || block.id === ignoreBlockId) continue;
    for (const person of blockPeople(day, block)) {
      const list = out.get(person.id) ?? [];
      list.push({ blockId: block.id, from: extent.from, to: extent.to, wholeTeam: block.wholeTeam });
      out.set(person.id, list);
    }
  }
  return out;
}

/** Why a person can't take a block of `span` times from index `from`, in words, or null when they're free. */
export function whyNotFree(day: Day, person: Person, from: number, span: number, ignoreBlockId?: string): string | null {
  const start = day.slots[from];
  if (!start) return null;
  if (!hasArrived(person, start)) return `${person.name} arrives at ${formatMinutes(person.arrivesAt as number)}.`;
  const to = from + span - 1;
  const clash = (covers(day, ignoreBlockId).get(person.id) ?? []).find((c) => c.from <= to && c.to >= from);
  return clash ? `${person.name} is already in a block at ${formatMinutes(day.slots[Math.max(from, clash.from)].startsAt)}.` : null;
}

/** People who could join a block there, in row order. */
export function freePeople(day: Day, from: number, span: number, ignoreBlockId?: string): Person[] {
  return day.people.filter((p) => whyNotFree(day, p, from, span, ignoreBlockId) === null);
}

/** Cells for every block that fits the day: one piece per run of neighbouring rows. */
export function placeBlocks(day: Day): Placement[] {
  const rowOf = new Map(day.people.map((p, i) => [p.id, i]));
  const out: Placement[] = [];
  for (const block of day.blocks) {
    const extent = blockExtent(day, block);
    if (!extent) continue;
    const rows = blockPeople(day, block)
      .map((p) => rowOf.get(p.id) as number)
      .sort((a, b) => a - b);
    for (let i = 0; i < rows.length; ) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
      const ids = day.people.slice(rows[i], rows[j] + 1).map((p) => p.id);
      out.push({
        blockId: block.id,
        row: rows[i] + 1,
        col: extent.from + 1,
        rowSpan: j - i + 1,
        colSpan: block.span,
        personIds: ids,
        alsoIds: rows.filter((_, k) => k < i || k > j).map((r) => day.people[r].id),
      });
      i = j + 1;
    }
  }
  return out;
}

/** "1 time" / "3 times · 7:00–8:30 AM" is built by the caller from this: the covered times, in order. */
export function coveredSlots(day: Day, block: Block): Slot[] {
  const extent = blockExtent(day, block);
  return extent ? day.slots.slice(extent.from, extent.to + 1) : [];
}
