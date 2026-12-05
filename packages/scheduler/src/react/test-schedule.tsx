// A small week for the schedule screen tests.

import type { ReactNode } from "react";
import { vi } from "vitest";

import type { Category, Day, Week } from "../model";
import { ScheduleHostProvider, type ScheduleActions } from "./host";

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

/** A render wrapper that hosts the sheets with the given actions (the rest are mocks that do nothing). `taskLinks` false hosts it like the schedule app, which has no tasks. */
export function withHost(actions: Partial<ScheduleActions> = {}, taskLinks = true) {
  const all = { saveDay: vi.fn(), createDay: vi.fn(), deleteDay: vi.fn(), saveCategories: vi.fn(), ...actions } as ScheduleActions;
  return function Host({ children }: { children: ReactNode }) {
    return <ScheduleHostProvider actions={all} renderTaskLinks={taskLinks ? () => null : undefined}>{children}</ScheduleHostProvider>;
  };
}
