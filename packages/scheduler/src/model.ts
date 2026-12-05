// The shapes of a schedule day, as the browser edits it and the server saves it (spec §3). Types only, safe in a client bundle.
// Times are the store's wall-clock minutes after midnight; a day is a plain "YYYY-MM-DD".

export type Slot = { id: string; startsAt: number; endsAt: number };

export type Person = {
  id: string;
  name: string;
  roleLabel: string | null;
  userId: string | null;
  arrivesAt: number | null;
  position: number;
};

export type Block = {
  id: string;
  startSlotId: string;
  span: number;
  label: string;
  note: string | null;
  categoryId: string | null;
  wholeTeam: boolean;
  personIds: string[];
};

export type Link = { blockId: string; taskId: string };

export type Category = { id: string; name: string; hue: number; position: number; version: number };

/** One store day. `slots` stay in start order, `people` in position order. */
export type Day = {
  id: string;
  day: string;
  version: number;
  priorities: string | null;
  slots: Slot[];
  people: Person[];
  blocks: Block[];
  links: Link[];
};

/** Monday to Sunday of one week: the days that have a schedule, plus the store's colours. */
export type Week = { start: string; days: Day[]; categories: Category[] };

/** An open task a block can link to (the app builds these; the package never reads tasks). */
export type ScheduleTask = {
  id: string;
  title: string;
  assigneeName: string | null;
  dueDate: string | null;
  status: string;
  forText: string | null;
};

export type ScheduleTaskSource = { tasks: ScheduleTask[]; canLink: boolean };

/** A rule the day breaks, in words for the person editing it. */
export type Issue = { code: string; message: string; blockId?: string; personId?: string; slotId?: string };
