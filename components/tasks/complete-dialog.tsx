// Mark complete always asks first (0.8.1 spec §4.3): Cancel first and focused, so a stray Enter backs out. A linked task
// names its effect. A refusal (nothing published, a Quick Adjust still a draft) stays here, in words, under the question.

"use client";

import { useState } from "react";

import { completeTaskAction } from "@/app/(app)/tasks/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import type { TaskRow } from "@/lib/tasks/types";
import { COMPLETE_QUESTION, completeEffect } from "@/lib/tasks/words";

import { useFocusCancel } from "./use-focus-cancel";

type CompleteDialogProps = { task: TaskRow; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void };

export function CompleteDialog({ task, open, onOpenChange, onDone }: CompleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const cancel = useFocusCancel(open);
  const link =
    task.floor === null || task.fixtureName === null
      ? null
      : { name: task.fixtureName, publishedVersion: task.floor.kind === "planogram" ? task.floor.published : null, quickAdjust: task.floor.kind === "adjustment" };

  async function confirm() {
    setBusy(true);
    setRefusal(null);
    try {
      const reply = await completeTaskAction({ id: task.id, expectedPublished: link?.publishedVersion ?? null });
      if (reply.status === "saved") {
        onOpenChange(false);
        onDone();
      } else setRefusal(reply.message);
    } catch {
      setRefusal("Couldn't save that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))} title={COMPLETE_QUESTION} description={completeEffect(link) ?? undefined}>
      {refusal ? (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      ) : null}
      <DialogFooter>
        <Button ref={cancel} variant="secondary" autoFocus disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button onClick={confirm} loading={busy} loadingText="Completing…">
          Mark complete
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
