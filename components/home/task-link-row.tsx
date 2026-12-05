// One task on a Home card (0.8.1 spec §5.4): a link to the task sheet (`/tasks?open=<id>`), never a button: Home stays
// read-only. Title, "For Table 1 · Sam Lee · Due Dec 5", and the status chip.

import Link from "next/link";

import { TaskStatusBadge } from "@/components/tasks/task-status-badge";
import { taskStatus } from "@/lib/tasks/status";
import type { TaskRow } from "@/lib/tasks/types";
import { taskMeta } from "@/lib/tasks/words";

import { RowChevron } from "./row-chevron";

export function TaskLinkRow({ task, today }: { task: TaskRow; today: string }) {
  return (
    <li>
      <Link href={`/tasks?open=${task.id}`} data-task-link={task.id} className="flex min-h-11 items-center gap-2 py-2 motion-safe:active:bg-line-subtle">
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="font-medium text-ink wrap-break-word">{task.title}</span>
          <span className="text-sm text-ink-muted wrap-break-word">{taskMeta(task, today).join(" · ")}</span>
        </span>
        <TaskStatusBadge status={taskStatus(task, today)} />
        <RowChevron />
      </Link>
    </li>
  );
}
