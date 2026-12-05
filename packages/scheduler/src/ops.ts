// Every edit of a day, as a pure function (spec §5.2). An op returns the new day, or refuses with words when
// the result would break a rule the day didn't already break, so a day in the editor stays valid.

import { blockExtent } from "./grid";
import type { Block, Day, Person, Slot } from "./model";
import { validate } from "./validate";

export type Result = { ok: true; day: Day } | { ok: false; issues: string[] };

const refuse = (...issues: string[]): Result => ({ ok: false, issues });

function finish(before: Day, after: Day): Result {
  const known = new Set(validate(before).map((i) => i.message));
  const added = validate(after).filter((i) => !known.has(i.message));
  return added.length > 0 ? refuse(...new Set(added.map((i) => i.message))) : { ok: true, day: after };
}

const byStart = (slots: Slot[]) => [...slots].sort((a, b) => a.startsAt - b.startsAt);
const renumber = (people: Person[]) => people.map((p, position) => ({ ...p, position }));
const noBlock = () => refuse("That block isn't on this day.");
const noPerson = () => refuse("That person isn't on this day.");
const noTime = () => refuse("That time isn't on this day.");

// Blocks

export type NewBlock = Partial<Pick<Block, "span" | "note" | "categoryId" | "wholeTeam" | "personIds">> &
  Pick<Block, "id" | "startSlotId" | "label">;

export function addBlock(day: Day, input: NewBlock): Result {
  const block: Block = { span: 1, note: null, categoryId: null, wholeTeam: false, personIds: [], ...input };
  return finish(day, { ...day, blocks: [...day.blocks, block] });
}

export type BlockPatch = Partial<Omit<Block, "id">>;

/** Change anything about a block, including where it starts (a move) and how long it is. */
export function updateBlock(day: Day, id: string, patch: BlockPatch): Result {
  if (!day.blocks.some((b) => b.id === id)) return noBlock();
  const blocks = day.blocks.map((b) => {
    if (b.id !== id) return b;
    const next = { ...b, ...patch };
    return next.wholeTeam ? { ...next, personIds: [] } : next;
  });
  return finish(day, { ...day, blocks });
}

export function deleteBlock(day: Day, id: string): Result {
  if (!day.blocks.some((b) => b.id === id)) return noBlock();
  return finish(day, dropBlocks(day, new Set([id])));
}

function dropBlocks(day: Day, ids: Set<string>): Day {
  return { ...day, blocks: day.blocks.filter((b) => !ids.has(b.id)), links: day.links.filter((l) => !ids.has(l.blockId)) };
}

// Tasks

export function link(day: Day, blockId: string, taskId: string): Result {
  if (!day.blocks.some((b) => b.id === blockId)) return noBlock();
  if (day.links.some((l) => l.blockId === blockId && l.taskId === taskId)) return { ok: true, day };
  return finish(day, { ...day, links: [...day.links, { blockId, taskId }] });
}

export function unlink(day: Day, blockId: string, taskId: string): Result {
  return finish(day, { ...day, links: day.links.filter((l) => !(l.blockId === blockId && l.taskId === taskId)) });
}

// People

export type NewPerson = Partial<Pick<Person, "roleLabel" | "userId" | "arrivesAt">> & Pick<Person, "id" | "name">;

export function addPerson(day: Day, input: NewPerson): Result {
  const person: Person = { roleLabel: null, userId: null, arrivesAt: null, ...input, position: day.people.length };
  return finish(day, { ...day, people: [...day.people, person] });
}

export function updatePerson(day: Day, id: string, patch: Partial<Omit<Person, "id" | "position">>): Result {
  if (!day.people.some((p) => p.id === id)) return noPerson();
  return finish(day, { ...day, people: day.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
}

/** Put a person at a row (0-based); the others close up. */
export function movePerson(day: Day, id: string, toIndex: number): Result {
  const person = day.people.find((p) => p.id === id);
  if (!person) return noPerson();
  const rest = day.people.filter((p) => p.id !== id);
  rest.splice(Math.max(0, Math.min(toIndex, rest.length)), 0, person);
  return finish(day, { ...day, people: renumber(rest) });
}

/** Removing someone takes them out of their blocks; a block left with nobody goes, with its task links. */
export function deletePerson(day: Day, id: string): Result {
  if (!day.people.some((p) => p.id === id)) return noPerson();
  const emptied = new Set<string>();
  const blocks = day.blocks.map((b) => {
    if (!b.personIds.includes(id)) return b;
    const personIds = b.personIds.filter((p) => p !== id);
    if (personIds.length === 0) emptied.add(b.id);
    return { ...b, personIds };
  });
  const people = renumber(day.people.filter((p) => p.id !== id));
  return finish(day, dropBlocks({ ...day, people, blocks }, emptied));
}

// Times

/** A block that runs across the new time grows by one so it covers what it covered before and the new time. */
export function addSlot(day: Day, slot: Slot): Result {
  const slots = byStart([...day.slots, slot]);
  const at = slots.findIndex((s) => s.id === slot.id);
  const blocks = day.blocks.map((b) => {
    const e = blockExtent(day, b);
    return e && e.from < at && e.to >= at ? { ...b, span: b.span + 1 } : b;
  });
  return finish(day, { ...day, slots, blocks });
}

/** Change a time's start and end. It may not overlap a neighbour or jump past one. */
export function retimeSlot(day: Day, id: string, startsAt: number, endsAt: number): Result {
  if (!day.slots.some((s) => s.id === id)) return noTime();
  const slots = day.slots.map((s) => (s.id === id ? { ...s, startsAt, endsAt } : s));
  const sorted = byStart(slots);
  if (sorted.some((s, i) => s.id !== slots[i].id)) return refuse("A time can't move past another time.");
  return finish(day, { ...day, slots });
}

/**
 * Delete a time (Electron's rule, spec §5.6). A block that starts in it with a span of 2 or more starts at the
 * next time one shorter; a one-time block moves to the next time (the previous one if this was the last); a
 * block that started earlier and covers it shrinks by one. The next time's minutes don't change. Only when the
 * day has no other time do the blocks go. A move that double-books someone is refused with the validate words.
 */
export function deleteSlot(day: Day, id: string): Result {
  const at = day.slots.findIndex((s) => s.id === id);
  if (at < 0) return noTime();
  const slots = day.slots.filter((s) => s.id !== id);
  if (slots.length === 0) return finish(day, dropBlocks({ ...day, slots }, new Set(day.blocks.map((b) => b.id))));
  const target = (day.slots[at + 1] ?? day.slots[at - 1]).id;
  const blocks = day.blocks.map((b) => {
    const e = blockExtent(day, b);
    if (!e || e.to < at) return b;
    if (e.from === at) return { ...b, startSlotId: target, span: Math.max(1, b.span - 1) };
    return e.from < at ? { ...b, span: b.span - 1 } : b;
  });
  return finish(day, { ...day, slots, blocks });
}
