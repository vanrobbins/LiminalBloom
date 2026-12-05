// The numbers of spec §7. DB checks and zod use the same ones.

export const MAX_SLOTS = 48;
export const MAX_PEOPLE = 100;
export const MAX_BLOCKS = 400;
/** People named in blocks across one day (fast council 12-04; keeps a save under the action size limit). */
export const MAX_BLOCK_PEOPLE = 5000;
export const MAX_TASKS_PER_BLOCK = 20;
export const MAX_CATEGORIES = 24;
/** A personal plan keeps up to this many days and blocks (0.8.4 spec §7.2); a store has no cap. */
export const MAX_PLAN_DAYS = 120;
export const MAX_PLAN_BLOCKS = 5000;
export const MAX_SPAN = 48;
export const STEP_MINUTES = 5;
export const DAY_MINUTES = 1440;

export const MAX_LABEL = 60;
export const MAX_NOTE = 300;
export const MAX_PRIORITIES = 200;
export const MAX_NAME = 40;
export const MAX_ROLE = 30;
export const MAX_CATEGORY_NAME = 30;
/** Personal schedules one account owns, and the people one schedule is shared with (0.8.4 spec §7.2). */
export const MAX_OWNED_PLANS = 20;
export const MAX_PLAN_SHARES = 20;
