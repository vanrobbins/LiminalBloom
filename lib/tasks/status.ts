// A task's status and order (0.8.1 spec §4.4). Pure. Overdue is never stored: it is the due date against the store's
// today, so due today is not overdue (the /planograms rule) and a completed task never is.

import { compareNames } from "@/lib/natural-sort";

import type { TaskStatus, TaskState } from "./types";

type StatusFields = { state: TaskState; dueDate: string | null };

export function taskStatus(task: StatusFields, today: string): TaskStatus {
  if (task.state === "complete") return "complete";
  return task.dueDate !== null && task.dueDate < today ? "overdue" : task.state;
}

const GROUP: Record<TaskStatus, number> = { overdue: 0, in_progress: 1, not_started: 2, complete: 3 };

type SortFields = StatusFields & { title: string; completedAt: Date | null };

/** Overdue (oldest due first), in progress, not started (soonest due first, undated last), each then by title; complete last, newest first. */
export function compareTasks(a: SortFields, b: SortFields, today: string): number {
  const [sa, sb] = [taskStatus(a, today), taskStatus(b, today)];
  if (sa !== sb) return GROUP[sa] - GROUP[sb];
  if (sa === "complete") return (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0) || compareNames(a.title, b.title);
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  return compareNames(a.title, b.title);
}

export const sortTasks = <T extends SortFields>(rows: readonly T[], today: string): T[] => [...rows].sort((a, b) => compareTasks(a, b, today));
