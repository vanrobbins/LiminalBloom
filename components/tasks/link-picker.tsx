// "For" (0.8.1 spec §4.2.2): Nothing linked, a planogram, or that planogram's Quick Adjust. Picking a planogram that has a
// Quick Adjust asks which one: "The planogram" or "Its Quick Adjust".

"use client";

import { useState } from "react";

import type { LinkChoice, TaskLink } from "@/lib/tasks/types";

import { PickerDialog, PickerField, type PickerOption } from "./picker-dialog";

type LinkPickerProps = { choices: readonly LinkChoice[]; value: TaskLink | null; onChange: (link: TaskLink | null) => void; /** The saved text, for a link no longer offered. */ savedText?: string | null };

export function linkLabel(link: TaskLink | null, choices: readonly LinkChoice[], savedText: string | null = null): string {
  if (!link) return "Nothing linked";
  const choice = choices.find((c) => c.planogramId === link.planogramId);
  if (!choice) return savedText ?? "Linked";
  return `${link.adjustmentId ? "Quick Adjust" : "Planogram"}: ${choice.name}`;
}

export function LinkPicker({ choices, value, onChange, savedText = null }: LinkPickerProps) {
  const [open, setOpen] = useState(false);
  // A planogram with a Quick Adjust asks which one before it closes.
  const [asking, setAsking] = useState<LinkChoice | null>(null);
  const done = (link: TaskLink | null) => () => {
    onChange(link);
    setAsking(null);
    setOpen(false);
  };
  const options: PickerOption[] = [
    { key: "none", label: "Nothing linked", selected: value === null, onPick: done(null) },
    ...choices.map((c) => ({
      key: c.planogramId,
      label: c.name,
      selected: value?.planogramId === c.planogramId,
      onPick: c.adjustmentId ? () => setAsking(c) : done({ planogramId: c.planogramId, adjustmentId: null }),
    })),
  ];
  const kinds: PickerOption[] = asking
    ? [
        { key: "planogram", label: "The planogram", selected: value?.planogramId === asking.planogramId && value.adjustmentId === null, onPick: done({ planogramId: asking.planogramId, adjustmentId: null }) },
        { key: "adjustment", label: "Its Quick Adjust", selected: value?.adjustmentId === asking.adjustmentId, onPick: done({ planogramId: asking.planogramId, adjustmentId: asking.adjustmentId }) },
      ]
    : [];
  return (
    <>
      <PickerField label="For" value={linkLabel(value, choices, savedText)} onOpen={() => setOpen(true)} />
      <PickerDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAsking(null);
        }}
        title={asking ? asking.name : "For"}
        options={asking ? kinds : options}
        searchable={!asking}
        empty="No planogram matches."
      />
    </>
  );
}
