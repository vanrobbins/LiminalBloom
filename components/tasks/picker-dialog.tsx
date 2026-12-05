// The window the person and link pickers open (0.8.1 spec §5.2): a search field over a list of 44 px rows, as the zone
// search does it, because names can be long and a native select cannot be searched.

"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type PickerOption = { key: string; label: string; selected: boolean; onPick: () => void };

type PickerDialogProps = { open: boolean; onOpenChange: (open: boolean) => void; title: string; options: readonly PickerOption[]; searchable?: boolean; empty: string };

export function PickerDialog({ open, onOpenChange, title, options, searchable = true, empty }: PickerDialogProps) {
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSearch("");
        onOpenChange(next);
      }}
      title={title}
    >
      {searchable ? <Input label="Search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" /> : null}
      {shown.length === 0 ? (
        <p className="py-2 text-ink-muted">{empty}</p>
      ) : (
        <ul aria-label={title} className="flex flex-col divide-y divide-line-subtle">
          {shown.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                aria-pressed={o.selected}
                onClick={o.onPick}
                className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-safe:active:bg-line-subtle"
              >
                <span className="min-w-0 flex-1 wrap-break-word">{o.label}</span>
                {o.selected ? <Check aria-hidden="true" strokeWidth={2} className="size-4 shrink-0" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** The field the picker opens from: a label above a 44 px button showing the value. */
export function PickerField({ label, value, onOpen, error }: { label: string; value: string; onOpen: () => void; error?: string }) {
  const id = `${label.toLowerCase().replace(/\W+/g, "-")}-picker`;
  return (
    <div className="flex flex-col gap-1">
      <span id={`${id}-label`} className="text-sm text-ink">
        {label}
      </span>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${id}-label ${id}-value`}
        onClick={onOpen}
        className="flex min-h-11 w-full items-center rounded border border-line-strong bg-raised px-3 text-left text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <span id={`${id}-value`} className="min-w-0 flex-1 wrap-break-word">
          {value}
        </span>
      </button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
