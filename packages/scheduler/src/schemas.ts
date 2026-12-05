// What a save may carry, checked on the server whatever the browser sent (spec §5.3, §7).

import { z } from "zod";

import {
  DAY_MINUTES, MAX_BLOCKS, MAX_CATEGORIES, MAX_CATEGORY_NAME, MAX_LABEL, MAX_NAME, MAX_NOTE, MAX_PEOPLE,
  MAX_PRIORITIES, MAX_ROLE, MAX_SLOTS, MAX_SPAN, MAX_TASKS_PER_BLOCK, STEP_MINUTES,
} from "./limits";
import { isDate } from "./time";

export const id = z.uuid();
export const ids = z.array(id).max(MAX_BLOCKS * MAX_TASKS_PER_BLOCK);
export const minutes = z
  .number()
  .int()
  .min(0)
  .max(DAY_MINUTES)
  .refine((n) => n % STEP_MINUTES === 0, "Use 5-minute steps.");
const version = z.number().int().min(0);
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().max(max).nullable();

const slot = z.object({
  id,
  startsAt: minutes.refine((n) => n <= DAY_MINUTES - STEP_MINUTES),
  endsAt: minutes.refine((n) => n >= STEP_MINUTES),
});

const person = z.object({
  id,
  name: text(MAX_NAME),
  roleLabel: optionalText(MAX_ROLE),
  userId: z.string().min(1).max(200).nullable(),
  arrivesAt: minutes.refine((n) => n <= DAY_MINUTES - STEP_MINUTES).nullable(),
  position: z.number().int().min(0).max(MAX_PEOPLE),
});

const block = z.object({
  id,
  startSlotId: id,
  span: z.number().int().min(1).max(MAX_SPAN),
  label: text(MAX_LABEL),
  note: optionalText(MAX_NOTE),
  categoryId: id.nullable(),
  wholeTeam: z.boolean(),
  personIds: z.array(id).max(MAX_PEOPLE),
});

const link = z.object({ blockId: id, taskId: id });

export const dayChange = z.object({
  dayId: id,
  expectedVersion: version,
  priorities: z.string().max(MAX_PRIORITIES).nullable().optional(),
  slots: z.object({ upserts: z.array(slot).max(MAX_SLOTS), deletes: z.array(id).max(MAX_SLOTS) }),
  people: z.object({ upserts: z.array(person).max(MAX_PEOPLE), deletes: z.array(id).max(MAX_PEOPLE) }),
  blocks: z.object({ upserts: z.array(block).max(MAX_BLOCKS), deletes: z.array(id).max(MAX_BLOCKS) }),
  links: z.object({
    adds: z.array(link).max(MAX_BLOCKS * MAX_TASKS_PER_BLOCK),
    removes: z.array(link).max(MAX_BLOCKS * MAX_TASKS_PER_BLOCK),
  }),
});

export const newDay = z.object({
  day: z.string().refine(isDate, "That isn't a date."),
  copyFrom: id.optional(),
  blocksToo: z.boolean(),
});

export const categoriesChange = z.object({
  upserts: z
    .array(
      z.object({
        id,
        name: text(MAX_CATEGORY_NAME),
        hue: z.number().int().min(0).max(359),
        position: z.number().int().min(0).max(MAX_CATEGORIES),
        expectedVersion: version.nullable(),
      }),
    )
    .max(MAX_CATEGORIES),
  deletes: z.array(z.object({ id, expectedVersion: version })).max(MAX_CATEGORIES),
});

/** A day and the version the browser last saw (delete). */
export const dayRef = z.object({ dayId: id, expectedVersion: version });

export type DayChangeInput = z.infer<typeof dayChange>;
export type DayRefInput = z.infer<typeof dayRef>;
export type NewDayInput = z.infer<typeof newDay>;
export type CategoriesChangeInput = z.infer<typeof categoriesChange>;
