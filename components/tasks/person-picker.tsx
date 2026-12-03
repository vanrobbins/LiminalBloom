// "Assigned to" (0.8.1 spec §4.2.1): Nobody yet, or one person of the store, the viewer first as "You".

"use client";

import { useState } from "react";

import type { Person } from "@/lib/tasks/types";

import { PickerDialog, PickerField, type PickerOption } from "./picker-dialog";

type PersonPickerProps = { people: readonly Person[]; viewerId: string; value: string | null; onChange: (userId: string | null) => void; /** The saved name, for an assignee no longer in `people`. */ savedName?: string | null };

export function PersonPicker({ people, viewerId, value, onChange, savedName = null }: PersonPickerProps) {
  const [open, setOpen] = useState(false);
  const ordered = [...people.filter((p) => p.userId === viewerId), ...people.filter((p) => p.userId !== viewerId)];
  const nameOf = (p: Person) => (p.userId === viewerId ? "You" : p.name);
  const pick = (userId: string | null) => () => {
    onChange(userId);
    setOpen(false);
  };
  const options: PickerOption[] = [
    { key: "nobody", label: "Nobody yet", selected: value === null, onPick: pick(null) },
    ...ordered.map((p) => ({ key: p.userId, label: p.userId === viewerId ? `You (${p.name})` : p.name, selected: value === p.userId, onPick: pick(p.userId) })),
  ];
  const current = value === null ? "Nobody yet" : (people.find((p) => p.userId === value) ? nameOf(people.find((p) => p.userId === value)!) : (savedName ?? "Someone who left"));
  return (
    <>
      <PickerField label="Assigned to" value={current} onOpen={() => setOpen(true)} />
      <PickerDialog open={open} onOpenChange={setOpen} title="Assigned to" options={options} empty="No one matches." />
    </>
  );
}
