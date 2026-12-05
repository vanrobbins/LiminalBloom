// The schedule's app-only words (0.8.2 spec §2). The package keeps the words of its own rules (validate.ts).

export const SCHEDULE_WORDS = {
  cantChange: "Your role can't change the schedule.",
  reload: "Couldn't save that. Reload and try again.",
  noPerson: "That person isn't in this store.",
  noTask: "That task isn't in this store.",
  gone: "That day is gone. It has been reloaded.",
} as const;

/** "There's already a day for Tue, Dec 9. It has been loaded." */
export const dayExists = (label: string) => `There's already a day for ${label}. It has been loaded.`;

/** "Someone else changed this day. It has been reloaded; your last 3 changes weren't saved." */
export const conflictLine = (dropped: number) =>
  `Someone else changed this day. It has been reloaded; ${dropped === 1 ? "your last change wasn't" : `your last ${dropped} changes weren't`} saved.`;
