// Send for review (0.7.5 spec 4.1, 5.2): what changed (the preview the publish confirm shows), an optional note, Send. Pending
// auto-saves are flushed first and the version that came back is the one sent, so the review is of exactly what is on screen.
// With nobody able to publish, the dialog stays after sending to say so. The body mounts each time it opens, so the preview is fresh.

"use client";

import { useEffect, useState } from "react";

import { previewAdjustmentAction } from "@/app/(app)/planograms/adjust-actions";
import { previewDraftAction, sendForReviewAction } from "@/app/(app)/planograms/review-actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { faceSummary, type FaceChanges } from "@/lib/planograms/diff";
import { DRAFT_CHANGED_TEXT, NOTE_MAX } from "@/lib/planograms/review-words";

type ReviewSendDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fixtureId: string;
  /** null: the planogram's own draft. */
  adjustmentId: string | null;
  /** Waits for every pending save, then resolves to the draft's version as the last reply left it (null: no draft). */
  flush: () => Promise<number | null>;
  /** The draft was sent (`sent` is the round, when this send made one): the screen tells its peers and reloads. */
  onSent: (sent?: SentRound) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

/** The round a send made, and the draft's version after it (the send moves it). */
export type SentRound = { id: string; at: string; version: number };
type Shown = { changes: FaceChanges[]; isEmpty: boolean; blocked: boolean };

function SendBody({ fixtureId, adjustmentId, flush, onSent, onDone }: { fixtureId: string; adjustmentId: string | null; flush: () => Promise<number | null>; onSent: (sent?: SentRound) => void; onDone: () => void }) {
  const [preview, setPreview] = useState<Shown | null | "loading">("loading");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Sent, with nobody who can publish: the words stay up until they are read.
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const read: Promise<Shown | null> =
      adjustmentId === null ? previewDraftAction(fixtureId).then((p) => (p ? { changes: p.changes, isEmpty: p.isEmpty, blocked: p.issues.length > 0 } : null)) : previewAdjustmentAction(fixtureId, "draft").then((p) => (p ? { changes: p.changes, isEmpty: false, blocked: false } : null));
    read.then((p) => live && setPreview(p)).catch(() => live && setPreview(null));
    return () => {
      live = false;
    };
  }, [fixtureId, adjustmentId]);

  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      const version = await flush();
      if (version === null) {
        setMessage(DRAFT_CHANGED_TEXT);
        return;
      }
      const reply = await sendForReviewAction(fixtureId, adjustmentId, version, note);
      if (reply.status === "sent") {
        onSent({ id: reply.id, at: reply.at, version: reply.version });
        if (reply.noPublisher && reply.message) setWarning(reply.message);
        else onDone();
        return;
      }
      setMessage(reply.message);
      // Already waiting: the screen is out of date.
      if (reply.status === "already-waiting") onSent();
    } catch {
      setMessage("Couldn't send it. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (warning) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-ink">Sent for review.</p>
        <p role="status" className="text-sm text-ink-muted">
          {warning}
        </p>
        <Button onClick={onDone}>Done</Button>
      </div>
    );
  }
  if (preview === "loading") return <p className="text-ink-muted">Checking the draft…</p>;
  if (preview === null) return <p className="text-ink">This draft is no longer open. Close and reload.</p>;
  return (
    <div className="flex flex-col gap-4">
      {preview.isEmpty ? (
        <p className="text-ink">This clears the fixture.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-ink">{preview.changes.length === 0 ? <li>No changes from the published version.</li> : preview.changes.map((c) => <li key={c.faceId}>{faceSummary(c)}</li>)}</ul>
      )}
      <Textarea label="Note for the reviewer (optional)" value={note} maxLength={NOTE_MAX} rows={3} onChange={(e) => setNote(e.target.value)} hint={`${note.length} of ${NOTE_MAX}`} error={message ?? undefined} />
      {preview.blocked ? <p className="text-sm text-danger">Fix the marked placements before sending.</p> : null}
      <Button onClick={send} loading={busy} loadingText="Sending…" disabled={preview.blocked}>
        Send
      </Button>
    </div>
  );
}

export function ReviewSendDialog({ open, onOpenChange, fixtureId, adjustmentId, flush, onSent, onCloseAutoFocus }: ReviewSendDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Send for review?" description="Nobody can change the draft until it is reviewed or you withdraw it." onCloseAutoFocus={onCloseAutoFocus}>
      {open ? <SendBody fixtureId={fixtureId} adjustmentId={adjustmentId} flush={flush} onSent={onSent} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}
