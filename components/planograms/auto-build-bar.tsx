// The proposal bar (0.8.8 spec §4.4.6): replaces the corner bar while a proposal is open. "Auto-Build · 14 placed · 2 left out" (the left-out
// part opens the list), the model's note, "Not saved until you accept.", then Leave out (for the selected tile), Discard (confirm, Cancel first)
// and Accept. Two rows on a phone, one from tablet width; every control is 44 px.

"use client";

import { Check, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";

import { LeftOutList } from "./left-out-list";
import type { LeftOutLine } from "./use-auto-build";

type Props = {
  placed: number;
  leftOut: readonly LeftOutLine[];
  unmatched: number;
  note: string | null;
  /** Accept brings in the floor's tiles as well as these (a fixture with no published version or draft): the grid shows none of them. */
  floorBase?: boolean;
  /** Why Accept is off, or the server's refusal. */
  message: string | null;
  canAccept: boolean;
  accepting: boolean;
  /** The selected proposed tile's name: Leave out shows for it. */
  selectedName: string | null;
  onLeaveOut: () => void;
  onDiscard: () => void;
  onAccept: () => void;
};

export function AutoBuildBar({ placed, leftOut, unmatched, note, floorBase = false, message, canAccept, accepting, selectedName, onLeaveOut, onDiscard, onAccept }: Props) {
  const [listing, setListing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const any = leftOut.length > 0 || unmatched > 0;
  return (
    <div data-proposal-bar className="order-first flex w-full flex-col gap-2 rounded-lg border border-line-subtle bg-raised p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink tabular-nums">
        <span className="font-medium">Auto-Build</span>
        <span>·</span>
        <span>{placed} placed</span>
        {any ? (
          <>
            <span>·</span>
            <Button variant="ghost" onClick={() => setListing(true)}>
              {leftOut.length > 0 ? `${leftOut.length} left out` : "Left out"}
            </Button>
          </>
        ) : null}
      </div>
      {note ? <p className="line-clamp-2 text-sm text-ink-muted">{note}</p> : null}
      <p className="text-sm text-ink-muted">Not saved until you accept.</p>
      {floorBase ? <p className="text-sm text-ink-muted">Accept also brings in what is on the floor now.</p> : null}
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {selectedName ? (
          <Button variant="secondary" onClick={onLeaveOut}>
            <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-5" />
            Leave out
            <span className="sr-only">{selectedName}</span>
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => setDiscarding(true)}>
          Discard
        </Button>
        <Button onClick={onAccept} disabled={!canAccept} loading={accepting} loadingText="Accepting…">
          <Check aria-hidden="true" strokeWidth={1.75} className="size-5" />
          Accept
        </Button>
      </div>
      <LeftOutList open={listing} onOpenChange={setListing} lines={leftOut} unmatched={unmatched} />
      <Dialog open={discarding} onOpenChange={setDiscarding} title="Discard this Auto-Build?" description="Nothing on the draft changes.">
        <DialogFooter>
          <Button variant="secondary" autoFocus onClick={() => setDiscarding(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              setDiscarding(false);
              onDiscard();
            }}
          >
            Discard
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
