// Undo and redo as patches (spec §5.2), the shape of lib/layout/history.ts copied for a day: the before and after
// of just the rows an edit touched. A replay is skipped when something it touched has changed since, or when the
// result would break a rule.

import { linkKey, sameBlock, samePerson, sameSlot } from "./diff";
import type { Block, Day, Link, Person, Slot } from "./model";
import { validate } from "./validate";

type Row = Slot | Person | Block | Link | { priorities: string | null };
export type Change = { before: Row | undefined; after: Row | undefined };
export type Patch = ReadonlyMap<string, Change>;
export type History = { past: Patch[]; future: Patch[] };
export type Step = { history: History; day: Day; skipped: boolean };

export const EMPTY_HISTORY: History = { past: [], future: [] };
export const MAX_HISTORY = 200;

function rowsOf(day: Day): Map<string, Row> {
  const m = new Map<string, Row>();
  m.set("day", { priorities: day.priorities });
  for (const s of day.slots) m.set(`slot:${s.id}`, s);
  for (const p of day.people) m.set(`person:${p.id}`, p);
  for (const b of day.blocks) m.set(`block:${b.id}`, b);
  for (const l of day.links) m.set(`link:${l.blockId}:${l.taskId}`, l);
  return m;
}

function same(key: string, a: Row | undefined, b: Row | undefined): boolean {
  if (!a || !b) return a === b;
  if (key === "day") return (a as { priorities: string | null }).priorities === (b as { priorities: string | null }).priorities;
  if (key.startsWith("slot:")) return sameSlot(a as Slot, b as Slot);
  if (key.startsWith("person:")) return samePerson(a as Person, b as Person);
  if (key.startsWith("block:")) return sameBlock(a as Block, b as Block);
  return linkKey(a as Link) === linkKey(b as Link);
}

export function patchBetween(before: Day, after: Day): Patch {
  const a = rowsOf(before);
  const b = rowsOf(after);
  const patch = new Map<string, Change>();
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    if (!same(key, a.get(key), b.get(key))) patch.set(key, { before: a.get(key), after: b.get(key) });
  }
  return patch;
}

export function record(history: History, before: Day, after: Day): History {
  const patch = patchBetween(before, after);
  if (patch.size === 0) return history;
  return { past: [...history.past, patch].slice(-MAX_HISTORY), future: [] };
}

function replay(day: Day, patch: Patch, direction: "undo" | "redo"): Day | null {
  const now = rowsOf(day);
  for (const [key, change] of patch) {
    if (!same(key, now.get(key), direction === "undo" ? change.after : change.before)) return null;
  }
  for (const [key, change] of patch) {
    const target = direction === "undo" ? change.before : change.after;
    if (target) now.set(key, target);
    else now.delete(key);
  }
  const rows = [...now.entries()];
  const pick = <T>(prefix: string) => rows.filter(([k]) => k.startsWith(prefix)).map(([, r]) => r as T);
  const next: Day = {
    ...day,
    priorities: (now.get("day") as { priorities: string | null }).priorities,
    slots: pick<Slot>("slot:").sort((x, y) => x.startsAt - y.startsAt),
    people: pick<Person>("person:").sort((x, y) => x.position - y.position),
    blocks: pick<Block>("block:"),
    links: pick<Link>("link:"),
  };
  return validate(next).length === 0 ? next : null;
}

export function undo(history: History, day: Day): Step | null {
  const patch = history.past.at(-1);
  if (!patch) return null;
  const past = history.past.slice(0, -1);
  const next = replay(day, patch, "undo");
  if (!next) return { history: { past, future: history.future }, day, skipped: true };
  return { history: { past, future: [...history.future, patch] }, day: next, skipped: false };
}

export function redo(history: History, day: Day): Step | null {
  const patch = history.future.at(-1);
  if (!patch) return null;
  const future = history.future.slice(0, -1);
  const next = replay(day, patch, "redo");
  if (!next) return { history: { past: history.past, future: future }, day, skipped: true };
  return { history: { past: [...history.past, patch], future }, day: next, skipped: false };
}

export const canUndo = (history: History): boolean => history.past.length > 0;
export const canRedo = (history: History): boolean => history.future.length > 0;
