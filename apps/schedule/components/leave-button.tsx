// A sharee's Leave button: after a confirmation their access ends and they go back to the list.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";

import { leaveSchedule } from "@/app/s/[id]/share-actions";

export function LeaveButton({ planId, name }: { planId: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      const reply = await leaveSchedule(planId);
      if (reply.ok) router.push("/");
      else setError(reply.error);
    } catch {
      setError("Couldn't leave. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" aria-label={`Leave ${name}`} onClick={() => setOpen(true)}>
        Leave
      </Button>
      <Dialog open={open} onOpenChange={(next) => (busy ? null : setOpen(next))} title={`Leave ${name}?`} description="It leaves your list. The owner can share it with you again.">
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" autoFocus disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={leave} loading={busy} loadingText="Leaving…">
            Leave schedule
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
