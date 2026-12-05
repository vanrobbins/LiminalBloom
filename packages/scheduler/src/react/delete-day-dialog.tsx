// Deleting a day after a confirmation (spec §6.4): Cancel first and focused. Pinned to the version the editor holds, so a
// day someone else changed since is not deleted blind.

"use client";

import { useState } from "react";

import { deleteDay } from "@/app/(app)/schedule/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { SCHEDULE_WORDS } from "@/lib/schedule/words";
import type { Day } from "@liminal-bloom/scheduler/model";
import { dayLabel } from "@liminal-bloom/scheduler/time";

type DeleteDayDialogProps = { day: Day; open: boolean; onOpenChange: (open: boolean) => void; onDeleted: () => void };

const count = (n: number) => (n === 1 ? "Its 1 block and its task links go." : `Its ${n} blocks and their task links go.`);

export function DeleteDayDialog({ day, open, onOpenChange, onDeleted }: DeleteDayDialogProps) {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const label = dayLabel(day.day);

  async function confirm() {
    setBusy(true);
    setRefusal(null);
    try {
      const reply = await deleteDay({ dayId: day.id, expectedVersion: day.version });
      if (reply.ok || reply.reason === "gone") {
        onOpenChange(false);
        onDeleted();
      } else setRefusal(reply.reason === "conflict" ? "Someone else changed this day. Reload to see it." : SCHEDULE_WORDS.cantChange);
    } catch {
      setRefusal("Couldn't delete. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))} title={`Delete ${label}?`} description={`${day.blocks.length > 0 ? count(day.blocks.length) : "Its times and people go."} Tasks stay.`}>
      {refusal ? (
        <p role="alert" className="text-sm text-danger">
          {refusal}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" autoFocus disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} loading={busy} loadingText="Deleting…">
          Delete day
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
