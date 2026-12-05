// The sheet's actions (0.8.1 spec §5.1): Start and Mark complete for the assignee or a manager; Edit and Delete task (in ⋯)
// for tasks.manage on an open task. Feedback is on the control and in a line under it, never a toast: the row moves.
// The server checks every one again.

"use client";

import { Ellipsis, Play, SquarePen, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { startTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { TaskRow } from "@/lib/tasks/types";

import { CompleteDialog } from "./complete-dialog";
import { DeleteTaskDialog } from "./delete-task-dialog";

type TaskActionsProps = {
  task: TaskRow;
  viewerId: string;
  canManage: boolean;
  /** After the task is gone: the sheet closes. */
  onGone: () => void;
  /** Edit opens the form in the sheet (absent where there is no form). */
  onEdit?: () => void;
};

const ICON = { "aria-hidden": true, strokeWidth: 1.75, className: "size-4" } as const;

export function TaskActions({ task, viewerId, canManage, onGone, onEdit }: TaskActionsProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (task.state === "complete") return null;
  const mine = task.assigneeId === viewerId;
  const canAct = canManage || mine;

  async function start() {
    setStarting(true);
    setMessage(null);
    try {
      const reply = await startTaskAction({ id: task.id });
      if (reply.status === "saved") router.refresh();
      else setMessage(reply.message);
    } catch {
      setMessage("Couldn't save that. Check your connection and try again.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canAct && task.state === "not_started" ? (
          <Button variant="secondary" onClick={start} loading={starting} loadingText="Starting…">
            <Play {...ICON} />
            Start
          </Button>
        ) : null}
        {canAct ? <Button onClick={() => setCompleting(true)}>Mark complete</Button> : null}
        {canManage && onEdit ? (
          <Button variant="secondary" icon aria-label="Edit task" onClick={onEdit}>
            <SquarePen aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        ) : null}
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" icon aria-label="More actions">
                <Ellipsis aria-hidden="true" strokeWidth={1.75} className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end">
              <DropdownMenuItem onSelect={() => setDeleting(true)}>
                <Trash2 {...ICON} />
                Delete task
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
      {canAct ? <CompleteDialog task={task} open={completing} onOpenChange={setCompleting} onDone={() => router.refresh()} /> : null}
      {canManage ? <DeleteTaskDialog task={task} open={deleting} onOpenChange={setDeleting} onDeleted={onGone} /> : null}
    </div>
  );
}
