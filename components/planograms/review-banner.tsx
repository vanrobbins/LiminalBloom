// The review banner (0.7.5 spec 4.2-4.4, 5.2) over the editor and the adjust page. While a draft is waiting it says who sent it
// and when, with the actions this viewer may take: the sender withdraws; a publisher publishes, requests changes or withdraws.
// After changes were requested it says so, with the note, until the next send or publish; the draft can be edited again.
// A refusal (someone else acted first) shows inline here; the screen then reloads to what is there.

"use client";

import { useEffect, useRef, useState } from "react";

import { withdrawReviewAction } from "@/app/(app)/planograms/review-actions";
import { Button } from "@/components/ui/button";
import type { Round } from "@/lib/planograms/review";
import { bannerText } from "@/lib/planograms/review-words";

import { ReviewChangesDialog } from "./review-changes-dialog";

/** How long a lost race's message stays before the screen reloads. */
const LOST_RACE_MS = 3000;

type ReviewBannerProps = {
  /** The round shown: waiting, or the last one sent back. */
  round: Round;
  /** Server time as an ISO string, so the "2 h ago" is the same on the server and the client. */
  now: string;
  viewerId: string | undefined;
  canPublish: boolean;
  /** Publish: the screen opens its publish confirm (the editor) or Compare (the adjust page). */
  onPublish: () => void;
  /** The round was closed from here (`state`: withdrawn or sent back; none when it was found already closed): the screen tells its peers and reloads. */
  onChanged: (state?: "withdrawn" | "changes_requested") => void;
};

export function ReviewBanner({ round, now, viewerId, canPublish, onPublish, onChanged }: ReviewBannerProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const waiting = round.state === "waiting";
  // A lost race shows its words for a moment before the reload takes them away.
  const reload = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(reload.current), []);
  const isSender = viewerId !== undefined && round.sentBy === viewerId;

  async function withdraw() {
    setBusy(true);
    setMessage(null);
    try {
      const reply = await withdrawReviewAction(round.id, round.version);
      if (reply.status === "saved") return onChanged("withdrawn");
      setMessage(reply.message);
      // Someone else got there first: what is on screen is out of date.
      if (reply.status === "refused") reload.current = setTimeout(() => onChanged(), LOST_RACE_MS);
    } catch {
      setMessage("Couldn't withdraw. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="review-banner" data-state={round.state} className="flex flex-col gap-3 rounded-lg border border-line bg-info-tint p-3 text-info sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-medium">{bannerText(round, new Date(now))}</p>
      {waiting ? (
        <div className="flex flex-wrap items-center gap-2">
          {canPublish ? <Button onClick={onPublish}>Publish</Button> : null}
          {canPublish ? (
            <Button variant="secondary" onClick={() => setChanging(true)}>
              Request changes
            </Button>
          ) : null}
          {canPublish || isSender ? (
            <Button variant="secondary" onClick={withdraw} loading={busy} loadingText="Withdrawing…">
              Withdraw
            </Button>
          ) : null}
        </div>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-danger sm:basis-full">
          {message}
        </p>
      ) : null}
      {waiting && canPublish ? <ReviewChangesDialog open={changing} onOpenChange={setChanging} round={round} onSent={() => onChanged("changes_requested")} /> : null}
    </div>
  );
}
