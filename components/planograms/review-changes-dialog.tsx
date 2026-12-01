// Request changes (0.7.5 spec 4.3): a reviewer sends a waiting draft back with a note, which is required (300 characters at most).
// The round closes and the draft unlocks. A refusal (someone else acted first, or the note) stays in the dialog.

"use client";

import { useState } from "react";

import { requestChangesAction } from "@/app/(app)/planograms/review-actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Round } from "@/lib/planograms/review";
import { NOTE_MAX } from "@/lib/planograms/review-words";

type ReviewChangesDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; round: Round; onSent: () => void };

function ChangesBody({ round, onDone, onSent }: { round: Round; onDone: () => void; onSent: () => void }) {
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const empty = note.trim().length === 0;

  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      const reply = await requestChangesAction(round.id, round.version, note);
      if (reply.status === "saved") {
        onDone();
        onSent();
        return;
      }
      setMessage(reply.message);
    } catch {
      setMessage("Couldn't send it back. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Textarea label="What should change?" value={note} maxLength={NOTE_MAX} rows={4} onChange={(e) => setNote(e.target.value)} hint={`${note.length} of ${NOTE_MAX}`} error={message ?? undefined} />
      <Button onClick={send} disabled={empty} loading={busy} loadingText="Sending…">
        Request changes
      </Button>
    </div>
  );
}

export function ReviewChangesDialog({ open, onOpenChange, round, onSent }: ReviewChangesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Request changes" description={`It goes back to ${round.sentByName}, who can edit it and send it again.`}>
      {open ? <ChangesBody round={round} onDone={() => onOpenChange(false)} onSent={onSent} /> : null}
    </Dialog>
  );
}
