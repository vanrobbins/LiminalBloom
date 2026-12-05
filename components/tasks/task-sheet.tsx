// The task sheet (0.8.1 spec §5.1): a bottom sheet on a phone, a dialog from 768 px, as the location sheet does it. It is
// opened from a row (`?open=<id>`) and always shows the task as the page last read it, so Start and Mark complete are seen
// to land when the page refreshes.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";
import type { LinkChoice, Person, TaskRow } from "@/lib/tasks/types";
import { linkText } from "@/lib/tasks/words";

import { TaskActions } from "./task-actions";
import { TaskDetail } from "./task-detail";
import { TaskForm } from "./task-form";

type TaskSheetProps = {
  task: TaskRow | null;
  today: string;
  viewerId: string;
  canManage: boolean;
  onClose: () => void;
  /** For Edit (tasks.manage only). */
  people?: readonly Person[];
  choices?: readonly LinkChoice[];
};

export function TaskSheet({ task, today, viewerId, canManage, onClose, people = [], choices = [] }: TaskSheetProps) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  // Editing one task: the form replaces the details until Save or Cancel. A different task starts from its details.
  const [editingId, setEditingId] = useState<string | null>(null);
  const router = useRouter();
  const editing = task !== null && editingId === task.id;
  const body = task ? (
    editing ? (
      <TaskForm
        people={people}
        choices={choices}
        viewerId={viewerId}
        initial={{ title: task.title, note: task.note ?? "", link: task.planogramId ? { planogramId: task.planogramId, adjustmentId: task.adjustmentId } : null, assigneeId: task.leftStore ? null : task.assigneeId, dueDate: task.dueDate ?? "" }}
        editing={{ id: task.id, version: task.version, savedLink: linkText(task), savedAssignee: task.assigneeName }}
        onSaved={() => {
          setEditingId(null);
          router.refresh();
        }}
        onCancel={() => setEditingId(null)}
      />
    ) : (
      <div className="flex flex-col gap-4">
        <TaskDetail task={task} today={today} />
        <TaskActions task={task} viewerId={viewerId} canManage={canManage} onGone={() => {
          onClose();
          router.refresh();
        }} onEdit={() => setEditingId(task.id)} />
      </div>
    )
  ) : null;
  const change = (open: boolean) => {
    if (!open) {
      setEditingId(null);
      onClose();
    }
  };
  if (isPhone) {
    return (
      <BottomSheet open={task !== null} onOpenChange={change} title={task?.title ?? "Task"}>
        {body}
      </BottomSheet>
    );
  }
  return (
    <Dialog open={task !== null} onOpenChange={change} title={task?.title ?? "Task"}>
      {body}
    </Dialog>
  );
}
