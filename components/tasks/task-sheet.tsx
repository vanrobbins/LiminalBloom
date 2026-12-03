// The task sheet (0.8.1 spec §5.1): a bottom sheet on a phone, a dialog from 768 px, as the location sheet does it. It is
// opened from a row (`?open=<id>`) and always shows the task as the page last read it, so Start and Mark complete are seen
// to land when the page refreshes.

"use client";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";
import type { TaskRow } from "@/lib/tasks/types";

import { TaskActions } from "./task-actions";
import { TaskDetail } from "./task-detail";

type TaskSheetProps = {
  task: TaskRow | null;
  today: string;
  viewerId: string;
  canManage: boolean;
  onClose: () => void;
};

export function TaskSheet({ task, today, viewerId, canManage, onClose }: TaskSheetProps) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const body = task ? (
    <div className="flex flex-col gap-4">
      <TaskDetail task={task} today={today} />
      <TaskActions task={task} viewerId={viewerId} canManage={canManage} onGone={onClose} />
    </div>
  ) : null;
  const change = (open: boolean) => (open ? null : onClose());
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
