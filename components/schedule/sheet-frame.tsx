// The frame the person, time and colours sheets share: a bottom sheet on a phone, a dialog from 768 px (the task sheet's
// pattern). Always open while mounted; the dispatcher mounts it when something is opened and `close` unmounts it.

"use client";

import type { ReactNode } from "react";

import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Dialog } from "@/components/ui/dialog";

type SheetFrameProps = { title: string; description?: string; close: () => void; children: ReactNode };

export function SheetFrame({ title, description, close, children }: SheetFrameProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const change = (open: boolean) => {
    if (!open) close();
  };
  if (phone) {
    return (
      <BottomSheet open onOpenChange={change} title={title}>
        {description ? <p className="mb-3 text-sm text-ink-muted">{description}</p> : null}
        {children}
      </BottomSheet>
    );
  }
  return (
    <Dialog open onOpenChange={change} title={title} description={description}>
      {children}
    </Dialog>
  );
}

/** Refusal words from an op, or a save, under the form. */
export function Refusal({ lines }: { lines: readonly string[] }) {
  return lines.length === 0 ? null : (
    <div role="alert" className="flex flex-col gap-1 text-sm text-danger">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
