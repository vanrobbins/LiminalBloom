// A block's task with a checkbox (0.8.3 spec §7). Ticking asks 0.8.1's CompleteDialog; a refusal shows inside it and the box
// stays driven by task.state, so there is nothing to untick here. Enabled for the viewer's own task, or any task with tasks.manage.

"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { CompleteDialog } from "@/components/tasks/complete-dialog";

import { TaskLine, type TaskLineProps } from "./task-line";

export type TaskCheckProps = TaskLineProps & { viewerId: string; canManage: boolean };

export function TaskCheck({ item, today, viewerId, canManage }: TaskCheckProps) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const reasonId = useId();
  const { task } = item;
  const done = task.state === "complete";
  const allowed = canManage || task.assigneeId === viewerId;
  const reason = done ? null : allowed ? null : task.assigneeId === null ? "Only a manager can finish an unassigned task." : "Only the person it is assigned to, or a manager, can finish this.";

  return (
    <div className="flex items-start">
      <label className="flex min-h-11 min-w-11 items-center justify-center">
        <input
          type="checkbox"
          className="size-5 accent-brand"
          checked={done}
          disabled={done || !allowed}
          aria-label={`Mark ${task.title} complete`}
          aria-describedby={reason ? reasonId : undefined}
          onChange={() => setAsking(true)}
        />
      </label>
      <div className="min-w-0 flex-1">
        <TaskLine item={item} today={today} />
        {reason ? (
          <p id={reasonId} className="-mt-1 pb-2 text-sm text-ink-muted">
            {reason}
          </p>
        ) : null}
      </div>
      {allowed && !done ? <CompleteDialog task={task} open={asking} onOpenChange={setAsking} onDone={() => router.refresh()} /> : null}
    </div>
  );
}
