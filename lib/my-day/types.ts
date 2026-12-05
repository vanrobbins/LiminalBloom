// What My Day is given (0.8.3 spec §3): pure types, free of server-only code so components can import them.
// Built on the server by lib/my-day/queries.ts.

import type { TaskRow } from "@/lib/tasks/types";

/** A task's place in words and where it opens (locations.ts). */
export type TaskLocation = { words: string; href: string };

export type MyDayTask = { task: TaskRow; location: TaskLocation | null };

export type MyDayBlock = {
  id: string;
  /** Store wall-clock minutes. */
  startsAt: number;
  endsAt: number;
  label: string;
  note: string | null;
  category: { name: string; hue: number } | null;
  wholeTeam: boolean;
  /** The other named people in the block; empty for a whole-team block or when working alone. */
  others: string[];
  tasks: MyDayTask[];
  /** The store's clock is inside this block (today only). */
  now: boolean;
};

/** The viewer's next day on the schedule after the one shown; `startsAt` is null when they have no block that day. */
export type NextVmDay = { day: string; startsAt: number | null };

export type MyDayView = {
  day: string;
  today: string;
  /** The viewer has a person row on `day`. */
  onDay: boolean;
  priorities: string | null;
  arrivesAt: number | null;
  /** Everyone who shares a named block with the viewer, by first appearance. */
  coworkers: string[];
  /** Some block is a whole-team block. */
  wholeTeam: boolean;
  blocks: MyDayBlock[];
  /** Set only when `onDay` is false. */
  next: NextVmDay | null;
  /** The viewer's open tasks with no block today or later, in task order. */
  unscheduled: TaskRow[];
};
