// Deleting a day after a confirmation (spec §6.4): Cancel first and focused. Pinned to the version the editor holds, so a
// day someone else changed since is not deleted blind.

"use client";

import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";
import { SCHEDULE_WORDS } from "./words";
import type { Day } from "../model";
import { dayLabel } from "../time";

import { useScheduleHost } from "./host";

type DeleteDayDialogProps = { day: Day; open: boolean; onOpenChange: (open: boolean) => void; onDeleted: () => void };

// Task links exist only where the host renders them (Liminal Bloom); a personal schedule has no tasks to mention.
const count = (n: number, tasks: boolean) => (n === 1 ? `Its 1 block${tasks ? " and its task links" : ""} go${tasks ? "" : "es"}.` : `Its ${n} blocks${tasks ? " and their task links" : ""} go.`);

export function DeleteDayDialog({ day, open, onOpenChange, onDeleted }: DeleteDayDialogProps) {
  const { actions, renderTaskLinks } = useScheduleHost();
  const { deleteDay } = actions;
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
      } else setRefusal(
          reply.reason === "conflict"
            ? "Someone else changed this day. Reload to see it."
            : reply.reason === "limited"
              ? "Too many changes. Wait a minute and try again."
              : SCHEDULE_WORDS.cantChange,
        );
    } catch {
      setRefusal("Couldn't delete. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))} title={`Delete ${label}?`} description={`${day.blocks.length > 0 ? count(day.blocks.length, !!renderTaskLinks) : "Its times and people go."}${renderTaskLinks ? " Tasks stay." : ""}`}>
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
