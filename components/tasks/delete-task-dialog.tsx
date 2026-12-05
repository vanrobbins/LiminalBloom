// Deleting an open task after a confirmation (0.8.1 spec §4.2.6): Cancel first and focused, the delete pinned to the
// version the sheet read. A completed task is never offered this: it stays as the record.

"use client";

import { useState } from "react";

import { deleteTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import type { TaskRow } from "@/lib/tasks/types";

import { useFocusCancel } from "./use-focus-cancel";

type DeleteTaskDialogProps = { task: TaskRow; open: boolean; onOpenChange: (open: boolean) => void; onDeleted: () => void };

export function DeleteTaskDialog({ task, open, onOpenChange, onDeleted }: DeleteTaskDialogProps) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const cancel = useFocusCancel(open);

  async function confirm() {
    setBusy(true);
    setRefusal(null);
    try {
      const reply = await deleteTaskAction({ id: task.id, expectedVersion: task.version });
      if (reply.status === "saved") {
        onOpenChange(false);
        onDeleted();
      } else setRefusal(reply.message);
    } catch {
      setRefusal("Couldn't delete. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))} title="Delete task?" description={`"${task.title}" will be removed. This can't be undone.`}>
      {refusal ? (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      ) : null}
      <DialogFooter>
        <Button ref={cancel} variant="secondary" autoFocus disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} loading={busy} loadingText="Deleting…">
          Delete task
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
