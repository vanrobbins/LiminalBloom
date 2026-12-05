// Rename a schedule and change its time zone (owner only; the list shows the button to owners).

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";

import { renameSchedule } from "@/app/actions";

import { PlanFields } from "./plan-fields";

type Props = { id: string; name: string; timeZone: string; version: number; open: boolean; onOpenChange: (open: boolean) => void };

export function RenameSheet({ id, name: initialName, timeZone: initialZone, version, open, onOpenChange }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [timeZone, setTimeZone] = useState(initialZone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const reply = await renameSchedule({ id, name, timeZone, version });
      if (reply.ok) {
        onOpenChange(false);
        router.refresh();
      } else setError(reply.error);
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? null : onOpenChange(next))} title="Rename schedule">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <PlanFields name={name} timeZone={timeZone} onName={setName} onTimeZone={setTimeZone} disabled={busy} />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} loadingText="Saving…" disabled={name.trim() === ""}>
            Save
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
