// Review history (0.7.5 spec 5.2): every time this draft's layer was sent for review, newest first, each with how it ended.
// Read fresh each time the dialog opens.

"use client";

import { useEffect, useState } from "react";

import { reviewHistoryAction } from "@/app/(app)/planograms/review-actions";
import { Dialog } from "@/components/ui/dialog";
import type { Round } from "@/lib/planograms/review";
import { outcomeLine, sentLine } from "@/lib/planograms/review-words";

type ReviewHistoryProps = { open: boolean; onOpenChange: (open: boolean) => void; fixtureId: string; adjustmentId: string | null; onCloseAutoFocus?: (event: Event) => void };

/** The list itself, so a test can draw it without the dialog. */
export function ReviewRounds({ rounds }: { rounds: readonly Round[] }) {
  if (rounds.length === 0) return <p className="text-ink-muted">Nothing has been sent for review yet.</p>;
  return (
    <ol className="flex flex-col gap-3">
      {rounds.map((round) => (
        <li key={round.id} data-testid="review-round" className="flex flex-col gap-0.5 border-b border-line-subtle pb-3 last:border-b-0 last:pb-0">
          <span className="text-ink">{sentLine(round)}</span>
          <span className="text-sm text-ink-muted">{outcomeLine(round) ?? "Waiting for review"}</span>
        </li>
      ))}
    </ol>
  );
}

function HistoryBody({ fixtureId, adjustmentId }: { fixtureId: string; adjustmentId: string | null }) {
  const [rounds, setRounds] = useState<Round[] | null | "failed">(null);
  useEffect(() => {
    let live = true;
    reviewHistoryAction(fixtureId, adjustmentId)
      .then((list) => live && setRounds(list))
      .catch(() => live && setRounds("failed"));
    return () => {
      live = false;
    };
  }, [fixtureId, adjustmentId]);
  if (rounds === null) return <p className="text-ink-muted">Loading…</p>;
  if (rounds === "failed") return <p className="text-danger">Couldn&apos;t load the history. Check the connection and try again.</p>;
  return <ReviewRounds rounds={rounds} />;
}

export function ReviewHistory({ open, onOpenChange, fixtureId, adjustmentId, onCloseAutoFocus }: ReviewHistoryProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Review history" onCloseAutoFocus={onCloseAutoFocus}>
      {open ? <HistoryBody fixtureId={fixtureId} adjustmentId={adjustmentId} /> : null}
    </Dialog>
  );
}
