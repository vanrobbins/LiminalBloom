// One picked file in the import: its name, what it holds (or why it can't be imported) and its day, editable.

"use client";

import { useId } from "react";

import { dayLabel, isDate } from "@liminal-bloom/scheduler/time";

import type { Folded } from "@/lib/import/fold";

const INPUT = "min-h-11 rounded border border-line-strong bg-raised px-3 text-base text-ink";

export type PreviewRow = { name: string; folded: Folded | { ok: false; error: string }; week: string | null };

function summary(folded: Folded & { ok: true }): string {
  const { stats } = folded;
  const parts = [`${stats.times} times`, `${stats.people} people`, `${stats.blocks} blocks`];
  if (stats.openColumns > 0) parts.push(`${stats.openColumns} open ${stats.openColumns === 1 ? "column" : "columns"} skipped`);
  if (stats.dropped > 0) parts.push(`${stats.dropped} ${stats.dropped === 1 ? "note" : "notes"} left out`);
  if (stats.uncoloured > 0) parts.push(`${stats.uncoloured} without a colour`);
  return parts.join(" · ");
}

export function ImportPreview({ row, date, onDate, clash }: { row: PreviewRow; date: string; onDate: (value: string) => void; clash: boolean }) {
  const id = useId();
  const bad = !row.folded.ok;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3">
      <p className="truncate text-base font-medium text-ink">{row.name}</p>
      {row.folded.ok ? <p className="text-sm text-ink-muted">{summary(row.folded)}</p> : <p role="alert" className="text-sm text-danger">{row.folded.error}</p>}
      {bad ? null : (
        <label htmlFor={id} className="flex flex-col gap-1 text-sm text-ink">
          Day
          <input id={id} type="date" className={INPUT} value={date} onChange={(event) => onDate(event.target.value)} />
          {date !== "" && isDate(date) ? <span className="text-ink-muted">{clash ? `${dayLabel(date)} is in another file too, so only the first is imported.` : dayLabel(date)}</span> : <span className="text-danger">Pick a date.</span>}
        </label>
      )}
    </li>
  );
}
