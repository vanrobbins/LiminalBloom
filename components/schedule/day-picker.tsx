// Seven day buttons for the Day view (spec §6.1): "Mon 8" … "Sun 14". Today carries a dot and a "Today" label for a
// screen reader; the selected day is marked by colour and a check, never colour alone. A day with a schedule is bold.

"use client";

import { Check } from "lucide-react";

import { weekDates } from "@liminal-bloom/scheduler/time";

type DayPickerProps = { weekStart: string; today: string; selected: string; scheduled: ReadonlySet<string>; onSelect: (date: string) => void };

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
/** "Mon 8". */
const short = (iso: string) => `${WEEKDAY.format(new Date(`${iso}T00:00:00Z`))} ${Number(iso.slice(8))}`;

export function DayPicker({ weekStart, today, selected, scheduled, onSelect }: DayPickerProps) {
  return (
    <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
      {weekDates(weekStart).map((date) => (
        <button
          key={date}
          type="button"
          aria-pressed={date === selected}
          onClick={() => onSelect(date)}
          className={`relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md border border-line-strong px-2 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-on-brand ${scheduled.has(date) ? "font-semibold" : "text-ink-muted"}`}
        >
          {date === selected ? <Check aria-hidden="true" strokeWidth={2} className="size-4" /> : null}
          {short(date)}
          {date === today ? (
            <>
              <span aria-hidden="true" className="absolute top-1 right-1 size-1.5 rounded-full bg-current" />
              <span className="sr-only">Today</span>
            </>
          ) : null}
        </button>
      ))}
    </div>
  );
}
