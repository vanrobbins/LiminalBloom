// A block's task with a checkbox (0.8.3 spec §7). Ticking asks 0.8.1's CompleteDialog; a refusal shows inside it and the box
// stays driven by task.state, so there is nothing to untick here. Enabled for the viewer's own task, or any task with tasks.manage.

"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { assigneeText } from "@/lib/tasks/words";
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
  const who = assigneeText(task);
  const reason = done || allowed ? null : who === "Unassigned" ? who : `${who.split(" ")[0]}'s task`;

  return (
    <div className="flex items-stretch">
      {/* The real checkbox covers the whole label (a 44 px-wide column the height of the row); the box beside it is only the picture. */}
      <label className="group relative flex min-h-11 min-w-11 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          className="peer absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          checked={done}
          disabled={done || !allowed}
          aria-label={`Mark ${task.title} complete`}
          aria-describedby={reason ? reasonId : undefined}
          onChange={() => setAsking(true)}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none flex size-5 items-center justify-center rounded border border-line-strong bg-raised group-has-checked:border-brand group-has-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
        >
          <Check strokeWidth={2.5} className="size-3.5 text-on-brand opacity-0 group-has-checked:opacity-100" />
        </span>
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
