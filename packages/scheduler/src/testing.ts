// Builders for the package's tests (not exported from the package).

import type { Block, Day, Person, Slot } from "./model";

export const slot = (id: string, startsAt: number, endsAt = startsAt + 30): Slot => ({ id, startsAt, endsAt });

export const person = (id: string, name = id, extra: Partial<Person> = {}): Person => ({
  id, name, roleLabel: null, userId: null, arrivesAt: null, position: 0, ...extra,
});

export const block = (id: string, startSlotId: string, personIds: string[], extra: Partial<Block> = {}): Block => ({
  id, startSlotId, span: 1, label: id, note: null, categoryId: null, wholeTeam: false, personIds, ...extra,
});

/** Four 30-minute times from 7:00 (t1..t4) and three people (a, b, c) in rows 0..2, no blocks. */
export function sampleDay(extra: Partial<Day> = {}): Day {
  return {
    id: "day1", day: "2026-12-09", version: 1, priorities: null,
    slots: [slot("t1", 420), slot("t2", 450), slot("t3", 480), slot("t4", 510)],
    people: [person("a", "Ann", { position: 0 }), person("b", "Bo", { position: 1 }), person("c", "Cy", { position: 2 })],
    blocks: [], links: [],
    ...extra,
  };
}
