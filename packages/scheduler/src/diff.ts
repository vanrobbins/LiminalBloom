// What changed between two versions of a day, as the change a save carries (spec §5.3). Compared by content:
// there are no versions below the day. Upserts for new or changed rows, deletes for rows that are gone.

import type { Block, Day, Link, Person, Slot } from "./model";

export type DayChanges = {
  /** Set only when the line changed; null clears it. */
  priorities?: string | null;
  slots: { upserts: Slot[]; deletes: string[] };
  people: { upserts: Person[]; deletes: string[] };
  blocks: { upserts: Block[]; deletes: string[] };
  links: { adds: Link[]; removes: Link[] };
};

export const linkKey = (l: Link) => `${l.blockId}:${l.taskId}`;
export const sameSlot = (a: Slot, b: Slot) => a.startsAt === b.startsAt && a.endsAt === b.endsAt;
export const samePerson = (a: Person, b: Person) =>
  a.name === b.name && a.roleLabel === b.roleLabel && a.userId === b.userId && a.arrivesAt === b.arrivesAt && a.position === b.position;
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
export const sameBlock = (a: Block, b: Block) =>
  a.startSlotId === b.startSlotId && a.span === b.span && a.label === b.label && a.note === b.note &&
  a.categoryId === b.categoryId && a.wholeTeam === b.wholeTeam && sameSet(a.personIds, b.personIds);

function rows<T extends { id: string }>(before: T[], after: T[], same: (a: T, b: T) => boolean) {
  const old = new Map(before.map((r) => [r.id, r]));
  const kept = new Set(after.map((r) => r.id));
  return {
    upserts: after.filter((r) => {
      const was = old.get(r.id);
      return !was || !same(was, r);
    }),
    deletes: before.filter((r) => !kept.has(r.id)).map((r) => r.id),
  };
}

export function diff(base: Day, next: Day): DayChanges {
  const was = new Set(base.links.map(linkKey));
  const now = new Set(next.links.map(linkKey));
  const changes: DayChanges = {
    slots: rows(base.slots, next.slots, sameSlot),
    people: rows(base.people, next.people, samePerson),
    blocks: rows(base.blocks, next.blocks, sameBlock),
    links: { adds: next.links.filter((l) => !was.has(linkKey(l))), removes: base.links.filter((l) => !now.has(linkKey(l))) },
  };
  if (base.priorities !== next.priorities) changes.priorities = next.priorities;
  return changes;
}

/** How many separate edits a change set holds (for "your last N changes weren't saved"). */
export function countChanges(c: DayChanges): number {
  return (
    (c.priorities !== undefined ? 1 : 0) +
    c.slots.upserts.length + c.slots.deletes.length + c.people.upserts.length + c.people.deletes.length +
    c.blocks.upserts.length + c.blocks.deletes.length + c.links.adds.length + c.links.removes.length
  );
}

export const isEmpty = (c: DayChanges): boolean => countChanges(c) === 0;
