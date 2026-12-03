// One task in a list (0.8.1 spec §5.1): the whole row is a button (44 px, background change on press), the same at every
// width. Title; "For Table 1 · Sam Lee · Due Dec 5" (parts left out when empty); status chip. A started task that is
// overdue shows Overdue as its chip and "Started Dec 2" under it.

"use client";

import { LocalTime } from "@/components/time/local-time";
import { taskStatus } from "@/lib/tasks/status";
import type { TaskRow as Task } from "@/lib/tasks/types";
import { assigneeText, dueText, linkText } from "@/lib/tasks/words";

import { TaskStatusBadge } from "./task-status-badge";

/** The second line's parts, in order: link, person, due date (an open task's) or nothing for a complete one's date. */
export function metaParts(task: Task, today: string): string[] {
  const link = linkText(task);
  const parts = [link ? `For ${link.replace(/^Planogram: /, "")}` : null, assigneeText(task), task.state === "complete" ? null : dueText(task.dueDate, today)];
  return parts.filter((p): p is string => p !== null);
}

type TaskRowProps = { task: Task; today: string; onOpen: (id: string) => void };

export function TaskRow({ task, today, onOpen }: TaskRowProps) {
  const status = taskStatus(task, today);
  const started = status === "overdue" && task.startedAt ? task.startedAt : null;
  return (
    <li>
      <button
        type="button"
        data-task-row={task.id}
        onClick={() => onOpen(task.id)}
        className="flex min-h-11 w-full items-start gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-safe:active:bg-line-subtle"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium text-ink wrap-break-word">{task.title}</span>
          <span className="text-sm text-ink-muted wrap-break-word">{metaParts(task, today).join(" · ")}</span>
          {started ? (
            <span className="text-sm text-ink-muted">
              Started <LocalTime at={started} />
            </span>
          ) : null}
        </span>
        <TaskStatusBadge status={status} />
      </button>
    </li>
  );
}
