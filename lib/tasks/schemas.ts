// Everything a task action receives, parsed before use (CODESTYLE rule 5).

import { z } from "zod";

import { dueDateInput } from "@/lib/planograms/schemas";

import { TASK_WORDS } from "./words";

export const TITLE_MAX = 120;
export const NOTE_MAX = 500;

export const taskId = z.uuid();
export const expectedVersion = z.int().min(1);

export const taskInput = z.object({
  title: z.string().trim().min(1, TASK_WORDS.titleEmpty).max(TITLE_MAX, TASK_WORDS.titleLong),
  note: z
    .string()
    .trim()
    .max(NOTE_MAX, TASK_WORDS.noteLong)
    .transform((s) => (s === "" ? null : s))
    .nullable(),
  // A Quick Adjust is always on a planogram: the shape has no adjustment without one.
  link: z.object({ planogramId: z.uuid(), adjustmentId: z.uuid().nullable() }).nullable(),
  assigneeId: z.string().min(1).max(200).nullable(),
  dueDate: dueDateInput,
});

export type TaskInput = z.infer<typeof taskInput>;

export const updateInput = taskInput.extend({ id: taskId, expectedVersion });
export const deleteInput = z.object({ id: taskId, expectedVersion });
export const stepInput = z.object({ id: taskId });
/** Complete also carries the published version the dialog named, so a newer publish is not marked unseen. */
export const completeInput = stepInput.extend({ expectedPublished: z.int().min(1).nullable().default(null) });
