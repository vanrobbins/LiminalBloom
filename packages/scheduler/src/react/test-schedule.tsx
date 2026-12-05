// A small week for the schedule screen tests.

import type { Category, Day, Week } from "@liminal-bloom/scheduler/model";

export const TODAY = "2026-12-09";
export const MONDAY = "2026-12-07";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const category: Category = { id: id(90), name: "Connect", hue: 210, position: 0, version: 1 };

export function day(date = TODAY, blocks = 1): Day {
  return {
    id: id(1),
    day: date,
    version: 3,
    priorities: null,
    slots: [{ id: id(10), startsAt: 420, endsAt: 450 }],
    people: [{ id: id(20), name: "Sam", roleLabel: null, userId: null, arrivesAt: null, position: 0 }],
    blocks: Array.from({ length: blocks }, (_, i) => ({ id: id(30 + i), startSlotId: id(10), span: 1, label: `Block ${i + 1}`, note: null, categoryId: category.id, wholeTeam: false, personIds: [id(20)] })),
    links: [],
  };
}

export const week = (days: Day[] = [day()]): Week => ({ start: MONDAY, days, categories: [category] });
