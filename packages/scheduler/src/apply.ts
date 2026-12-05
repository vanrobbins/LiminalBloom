// A change set applied to the stored day, in memory, so the server can run `validate` on what the day would become
// (spec §5.3 step 3). Pure. A person already on the day keeps their member link and, when linked, their copied name:
// only a new person can name a member, and that member is checked first (spec §5.3 step 4).

import type { DayChanges } from "./diff";
import { linkKey } from "./diff";
import type { Day, Person } from "./model";

const merge = <T extends { id: string }>(rows: T[], upserts: T[], deletes: string[], edit: (old: T | undefined, next: T) => T = (_o, n) => n): T[] => {
  const gone = new Set(deletes);
  const next = new Map(upserts.map((r) => [r.id, r]));
  const kept = rows.filter((r) => !gone.has(r.id)).map((r) => (next.has(r.id) ? edit(r, next.get(r.id) as T) : r));
  const had = new Set(rows.map((r) => r.id));
  return [...kept, ...upserts.filter((r) => !had.has(r.id) && !gone.has(r.id)).map((r) => edit(undefined, r))];
};

/** `names` is the member check's answer (user id -> name): a new linked person's name is the member's own. */
export function applyChanges(day: Day, change: DayChanges, names: ReadonlyMap<string, string> = new Map()): Day {
  const person = (old: Person | undefined, next: Person): Person => {
    if (old) return { ...next, userId: old.userId, name: old.userId ? old.name : next.name };
    return next.userId ? { ...next, name: names.get(next.userId) ?? next.name } : next;
  };
  const slots = merge(day.slots, change.slots.upserts, change.slots.deletes).sort((a, b) => a.startsAt - b.startsAt);
  const people = merge(day.people, change.people.upserts, change.people.deletes, person).sort((a, b) => a.position - b.position);
  const blocks = merge(day.blocks, change.blocks.upserts, change.blocks.deletes);
  const alive = new Set(blocks.map((b) => b.id));
  const removed = new Set(change.links.removes.map(linkKey));
  const links = [...day.links.filter((l) => !removed.has(linkKey(l))), ...change.links.adds].filter((l) => alive.has(l.blockId));
  return { ...day, priorities: change.priorities === undefined ? day.priorities : change.priorities, slots, people, blocks, links };
}
