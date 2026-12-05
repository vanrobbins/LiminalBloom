// One task linked to a block (the row inside TaskCheck, which adds the checkbox).

import Link from "next/link";

import type { MyDayTask } from "@/lib/my-day/types";
import { taskStatus } from "@/lib/tasks/status";
import { dueText } from "@/lib/tasks/words";

import { TaskStatusBadge } from "../tasks/task-status-badge";

export type TaskLineProps = { item: MyDayTask; today: string };

export function TaskLine({ item: { task, location }, today }: TaskLineProps) {
  const status = taskStatus(task, today);
  const due = task.state === "complete" ? null : dueText(task.dueDate, today)?.replace(/^Overdue · /, "Due ") ?? null;
  return (
    <div className="flex min-h-11 items-start gap-3 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <Link href={`/tasks?open=${task.id}`} className="font-medium wrap-break-word focus-visible:outline-2 focus-visible:outline-ink">
          {task.title}
        </Link>
        {due ? <span className="text-sm text-ink-muted">{due}</span> : null}
        {location ? (
          <Link href={location.href} className="text-sm text-ink-muted underline underline-offset-4 wrap-break-word focus-visible:outline-2 focus-visible:outline-ink">
            {location.words}
          </Link>
        ) : null}
      </span>
      {status === "overdue" || status === "in_progress" ? <TaskStatusBadge status={status} /> : null}
    </div>
  );
}
