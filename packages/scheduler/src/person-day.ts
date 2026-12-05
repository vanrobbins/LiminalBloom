// One person's day (0.8.3 spec §4.1, §4.4): their blocks in time order and the people they share them with. Pure.

import { blockExtent, blockPeople } from "./grid";
import type { Block, Day, Person } from "./model";

export type PersonBlock = {
  block: Block;
  startsAt: number;
  endsAt: number;
  /** The other named people in the block (empty for a whole-team block or when working alone). */
  others: Person[];
};

export type PersonDay = {
  /** Named blocks that list the person, and whole-team blocks starting at or after their arrival, in start order. */
  blocks: PersonBlock[];
  /** Everyone who shares a named block with the person, by first appearance. */
  coworkers: Person[];
  /** True when any of the blocks is a whole-team block. */
  wholeTeam: boolean;
  firstStart: number | null;
  lastEnd: number | null;
};

export type VmWindow = "before" | "during" | "after" | "none";

export function personDay(day: Day, personId: string): PersonDay {
  const blocks: PersonBlock[] = [];
  const coworkers = new Map<string, Person>();
  for (const block of day.blocks) {
    const extent = blockExtent(day, block);
    if (!extent) continue;
    const people = blockPeople(day, block);
    if (!people.some((p) => p.id === personId)) continue;
    const others = block.wholeTeam ? [] : people.filter((p) => p.id !== personId);
    for (const other of others) if (!coworkers.has(other.id)) coworkers.set(other.id, other);
    blocks.push({ block, startsAt: day.slots[extent.from].startsAt, endsAt: day.slots[extent.to].endsAt, others });
  }
  blocks.sort((a, b) => a.startsAt - b.startsAt || a.endsAt - b.endsAt);
  return {
    blocks,
    coworkers: [...coworkers.values()],
    wholeTeam: blocks.some((b) => b.block.wholeTeam),
    firstStart: blocks.length > 0 ? blocks[0].startsAt : null,
    lastEnd: blocks.length > 0 ? Math.max(...blocks.map((b) => b.endsAt)) : null,
  };
}

/** Where `minutes` (store wall clock) falls against the person's blocks; gaps between blocks are still "during". */
export function vmWindowNow(day: Pick<PersonDay, "firstStart" | "lastEnd">, minutes: number): VmWindow {
  if (day.firstStart === null || day.lastEnd === null) return "none";
  if (minutes < day.firstStart) return "before";
  return minutes < day.lastEnd ? "during" : "after";
}
