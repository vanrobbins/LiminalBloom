// New schedule: a button that opens a small form (name, time zone defaulting from the browser).

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";
import { Dialog, DialogFooter } from "@liminal-bloom/ui/dialog";

import { createSchedule } from "@/app/actions";

import { browserTimeZone, PlanFields } from "./plan-fields";

export function NewPlanSheet() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [timeZone, setTimeZone] = useState("UTC");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function show(next: boolean) {
    if (busy) return;
    if (next) {
      setName("");
      setTimeZone(browserTimeZone());
      setError(null);
    }
    setOpen(next);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const reply = await createSchedule({ name, timeZone });
      if (reply.ok && reply.id) {
        setOpen(false);
        router.push(`/s/${reply.id}`);
      } else setError(reply.ok ? "Couldn't create the schedule." : reply.error);
    } catch {
      setError("Couldn't create the schedule. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button onClick={() => show(true)}>New schedule</Button>
      <Dialog open={open} onOpenChange={show} title="New schedule">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <PlanFields name={name} timeZone={timeZone} onName={setName} onTimeZone={setTimeZone} disabled={busy} />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => show(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} loadingText="Creating…" disabled={name.trim() === ""}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
