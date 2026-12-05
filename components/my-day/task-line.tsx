// One task linked to a block, read-only for now. D5 replaces this with `TaskCheck` (same props) in block-card.tsx.

import Link from "next/link";

import type { MyDayTask } from "@/lib/my-day/types";
import { taskStatus } from "@/lib/tasks/status";

import { TaskStatusBadge } from "../tasks/task-status-badge";

export type TaskLineProps = { item: MyDayTask; today: string };

export function TaskLine({ item: { task, location }, today }: TaskLineProps) {
  return (
    <div className="flex min-h-11 items-start gap-3 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium wrap-break-word">{task.title}</span>
        {location ? (
          <Link href={location.href} className="text-sm text-ink-muted underline underline-offset-4 wrap-break-word focus-visible:outline-2 focus-visible:outline-ink">
            {location.words}
          </Link>
        ) : null}
      </span>
      <TaskStatusBadge status={taskStatus(task, today)} />
    </div>
  );
}
