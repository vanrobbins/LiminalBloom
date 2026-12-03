// A task's status as a small pill: icon, word and tone (0.8.1 spec §5.1). The word is always there, so the status
// reads without color. Overdue = danger, in progress = info, not started = neutral, complete = ok.

import { CircleAlert, CircleCheck, CircleDashed, CirclePlay } from "lucide-react";

import type { TaskStatus } from "@/lib/tasks/types";
import { STATUS_LABEL } from "@/lib/tasks/words";

const LOOK: Record<TaskStatus, { icon: typeof CircleAlert; classes: string }> = {
  overdue: { icon: CircleAlert, classes: "bg-danger-tint text-danger" },
  in_progress: { icon: CirclePlay, classes: "bg-info-tint text-info" },
  not_started: { icon: CircleDashed, classes: "bg-line-subtle text-ink-muted" },
  complete: { icon: CircleCheck, classes: "bg-ok-tint text-ok" },
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { icon: Icon, classes } = LOOK[status];
  return (
    <span data-task-status={status} className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${classes}`}>
      <Icon aria-hidden="true" strokeWidth={1.75} className="size-4" />
      {STATUS_LABEL[status]}
    </span>
  );
}
