// One choice of a few, side by side (Draft | Published, Front | Back). The
// current one is marked by a check as well as gold: never colour alone.

"use client";

import { Check } from "lucide-react";

type SegmentedControlProps<T extends string> = { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void; /** Tighter padding for four or more choices on a 375 px phone; targets stay 44 px tall. */ compact?: boolean };

export function SegmentedControl<T extends string>({ label, options, value, onChange, compact = false }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line-strong bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md ${compact ? "px-2.5" : "px-4"} text-sm whitespace-nowrap text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:bg-brand aria-pressed:text-on-brand motion-safe:transition-[colors,transform] motion-safe:duration-(--duration-fast) motion-safe:active:scale-[0.97]`}
        >
          {o.value === value ? <Check aria-hidden="true" strokeWidth={2} className="size-4" /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}
