// The words Tasks uses (0.8.1 spec §2): refusals, statuses, prefilled titles and the floor lines. Pure.
// Never "ticket", "issue", "todo" or "assignee" in what people read.

import { dueLabel } from "@/lib/planograms/dates";

import type { TaskFloor, TaskStatus } from "./types";

export const TASK_WORDS = {
  cantCreate: "Your role can't create tasks.",
  cantChange: "Your role can't change tasks.",
  notYours: "Only the person it's assigned to, or someone who manages tasks, can do that.",
  adjustmentDraft: "This Quick Adjust isn't published yet.",
  adjustmentEnded: "This Quick Adjust has ended. Ask whoever manages tasks to relink it.",
  stale: "Someone changed this task. Reload and try again.",
  notInStore: "That person isn't in this store.",
  gone: "That task isn't here any more.",
  alreadyComplete: "That task is already complete.",
  linkGone: "That planogram isn't here any more.",
  adjustmentGone: "That Quick Adjust isn't here any more.",
  completeLocked: "A completed task can't be changed.",
  titleEmpty: "Give the task a title.",
  titleLong: "Keep the title under 120 characters.",
  noteLong: "Keep the note under 500 characters.",
} as const;

export const publishedSince = (version: number) => `Version ${version} was published since you opened this. Reload.`;

export const nothingPublished = (name: string) => `Nothing is published on ${name} yet, so it can't be set on the floor.`;

export const STATUS_LABEL: Record<TaskStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  complete: "Complete",
  overdue: "Overdue",
};

/** The title a new task starts with from a planogram or its Quick Adjust (spec §4.2.3). */
export function prefillTitle(name: string, publishedVersion: number | null, quickAdjust: boolean): string {
  if (quickAdjust) return `Set the Quick Adjust on ${name}`;
  return publishedVersion !== null ? `Set ${name} to Version ${publishedVersion}` : `Set up ${name}`;
}

export const COMPLETE_QUESTION = "Mark complete?";

/** The complete dialog's description: a linked task names its effect, a plain one has none. */
export function completeEffect(link: { name: string; publishedVersion: number | null; quickAdjust: boolean } | null): string | null {
  if (!link) return null;
  if (link.quickAdjust) return `The Quick Adjust on ${link.name} will show as set on the floor.`;
  return link.publishedVersion !== null ? `${link.name} Version ${link.publishedVersion} will show as set on the floor.` : null;
}

/** "Set on the floor Dec 3 · Sam Lee", the dot form the status row uses. The day is the device's, so the caller formats the moment. */
export const setOnFloorText = (day: string, by: string) => `Set on the floor ${day} · ${by}`;

/** What the sheet says about the floor beside an open linked task, or null when there is nothing to say. */
export function floorNote(floor: TaskFloor | null): { text: string; at?: Date; by?: string } | null {
  if (!floor) return null;
  if (floor.set) return { text: "Set on the floor", at: floor.set.at, by: floor.set.by };
  if (floor.kind === "planogram" && floor.published !== null) return { text: `Version ${floor.published} isn't set on the floor yet` };
  return null;
}

/** "Due Dec 5" or "Overdue · Dec 5" for an open task, or nothing for one with no date. */
export function dueText(dueDate: string | null, today: string): string | null {
  return dueDate === null ? null : dueLabel(dueDate, today).text;
}

type Linked = { fixtureName: string | null; adjustmentId: string | null; planogramId: string | null };

/** "Planogram: Table 1" / "Quick Adjust: Table 1", or null with no link. */
export function linkText(task: Linked): string | null {
  if (task.planogramId === null || task.fixtureName === null) return null;
  return task.adjustmentId !== null ? `Quick Adjust: ${task.fixtureName}` : `Planogram: ${task.fixtureName}`;
}

/** Who it is for: the name, "Unassigned", and for someone who left the store the same "Unassigned" (the sheet adds the name). */
export const assigneeText = (task: { assigneeId: string | null; assigneeName: string | null; leftStore: boolean }): string => (task.assigneeId !== null && !task.leftStore && task.assigneeName ? task.assigneeName : "Unassigned");

/** The second line of a task row: "For Table 1 · Sam Lee · Due Dec 5", parts left out when empty ("Unassigned" with no one). */
export function taskMeta(task: Linked & { assigneeId: string | null; assigneeName: string | null; leftStore: boolean; state: string; dueDate: string | null }, today: string, badgeSaysOverdue = false): string[] {
  const link = linkText(task);
  const due = task.state === "complete" ? null : dueText(task.dueDate, today);
  const parts = [link ? `For ${link.replace(/^Planogram: /, "")}` : null, assigneeText(task), badgeSaysOverdue && due ? due.replace(/^Overdue · /, "Due ") : due];
  return parts.filter((p): p is string => p !== null);
}
