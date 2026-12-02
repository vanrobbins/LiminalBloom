// /company's Weekly logs (0.7.4 spec §5.5, 0.7.9 F-S1): for the picked week (last full week first), each store with who sent
// its stock log and what it sold, or "Not sent". A sent row opens that log's lines. For `company.stock` holders; a regional
// manager's rows are their region's stores.

"use client";

import { useId, useRef, useState } from "react";

import { weeklyLogsAction } from "@/app/(app)/company/weekly-actions";
import { Card } from "@/components/ui/card";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { weekLabel, weekStartLabel } from "@/lib/stock/week";
import type { WeeklyLogRow } from "@/lib/stock/weekly-logs";
import { weeklyLogText, weeklySummary } from "@/lib/stock/weekly-text";

import { WeeklyLogSheet, type OpenLog } from "./weekly-log-sheet";


export function WeeklyLogsSection({ rows: first, week: firstWeek, weeks }: { rows: WeeklyLogRow[]; week: string; weeks: string[] }) {
  const id = useId();
  // `picked` is the select; `week` is the week `rows` were read for. They differ while a pick loads or after it fails.
  const [picked, setPicked] = useState(firstWeek);
  const [week, setWeek] = useState(firstWeek);
  const [rows, setRows] = useState(first);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<OpenLog | null>(null);
  const latest = useRef(0);

  async function pick(next: string) {
    const ticket = ++latest.current;
    setFailed(false);
    setPicked(next);
    try {
      const found = await weeklyLogsAction(next);
      if (ticket !== latest.current) return;
      if (found) {
        setRows(found);
        setWeek(next);
      } else setFailed(true);
    } catch {
      if (ticket === latest.current) setFailed(true);
    }
  }

  const loading = picked !== week && !failed;
  const stale = picked !== week;
  return (
    <Card compact role="region" aria-labelledby="company-weekly-logs-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="company-weekly-logs-heading" className="text-lg font-semibold text-ink">
            Weekly logs
          </h2>
          <p className="text-sm text-ink-muted">
            {weekLabel(picked)}
            {stale ? "" : rows.length > 0 ? ` · ${weeklySummary(rows)}` : ""}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={id} className="text-sm text-ink">
            Week
          </label>
          <select id={id} value={picked} onChange={(event) => void pick(event.target.value)} className={FIELD_CLASSES}>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week of {weekStartLabel(w)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {failed ? (
        <p role="alert" className="mb-2 text-danger">
          Couldn&apos;t load that week. Check your connection and try again.{" "}
          <button type="button" onClick={() => void pick(picked)} className="min-h-11 underline focus-visible:outline-2 focus-visible:outline-gold">
            Try again
          </button>
        </p>
      ) : null}
      {stale ? (
        loading ? (
          <p role="status" className="text-ink-muted">
            Loading…
          </p>
        ) : null
      ) : rows.length === 0 ? (
        <p className="text-ink-muted">No stores yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-subtle">
          {rows.map((row) => {
            const line = (
              <>
                <span className="min-w-0 wrap-break-word text-ink">
                  <span className="font-medium">{row.storeName}</span>
                  {row.regionName ? <span className="text-ink-muted"> · {row.regionName}</span> : null}
                </span>
                <span className={row.sent ? "text-ink" : "text-ink-muted"}>{weeklyLogText(row)}</span>
              </>
            );
            const sent = row.sent;
            return (
              <li key={row.storeId}>
                {sent ? (
                  <button
                    type="button"
                    onClick={() => setOpen({ storeId: row.storeId, storeName: row.storeName, reportId: sent.reportId, by: sent.by, week })}
                    className="flex min-h-11 w-full flex-wrap items-baseline justify-between gap-x-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-gold"
                  >
                    {line}
                  </button>
                ) : (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">{line}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open ? <WeeklyLogSheet log={open} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
