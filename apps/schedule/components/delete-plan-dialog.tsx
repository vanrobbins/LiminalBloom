// Deleting a schedule after a confirmation: Cancel first and focused. Owner only (the list shows it to owners).

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";

import { deleteSchedule } from "@/app/actions";

type Props = { id: string; name: string; open: boolean; onOpenChange: (open: boolean) => void };

export function DeletePlanDialog({ id, name, open, onOpenChange }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const reply = await deleteSchedule({ id });
      if (reply.ok) {
        onOpenChange(false);
        router.refresh();
      } else setError(reply.error);
    } catch {
      setError("Couldn't delete. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (busy ? null : onOpenChange(next))}
      title={`Delete ${name}?`}
      description="Its days and colours go, and so does everyone's access to it."
    >
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" autoFocus disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm} loading={busy} loadingText="Deleting…">
          Delete schedule
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
