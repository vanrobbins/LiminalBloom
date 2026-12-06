// What Auto-Build left out and why (0.8.8 spec §6): "Crew sweater · Front — Blocked by Oxford shirt". A dialog from 768 px, a bottom sheet under.
// Suggestions that named nothing the person picked are one line at the end, never one by one.

"use client";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";

import type { LeftOutLine } from "./use-auto-build";

type Props = { open: boolean; onOpenChange: (open: boolean) => void; lines: readonly LeftOutLine[]; unmatched: number };

export function LeftOutList({ open, onOpenChange, lines, unmatched }: Props) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const body = (
    <div className="flex flex-col gap-3 pb-4">
      <dl className="flex flex-col gap-3">
        {lines.map((l, i) => (
          <div key={i} className="flex flex-col">
            <dt className="text-ink">{l.faceLabel ? `${l.name} · ${l.faceLabel}` : l.name}</dt>
            <dd className="text-sm text-ink-muted">{l.reason}</dd>
          </div>
        ))}
      </dl>
      {unmatched > 0 ? <p className="text-sm text-ink-muted">{`and ${unmatched} ${unmatched === 1 ? "suggestion" : "suggestions"} that didn't match`}</p> : null}
    </div>
  );
  if (isPhone) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange} title="Left out">
        {body}
      </BottomSheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Left out">
      {body}
    </Dialog>
  );
}
