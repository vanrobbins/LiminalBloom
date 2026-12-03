// Past weekly logs, newest first (0.7.4 spec §5.1b): week, who sent it and when, products, on hand, sold, skipped.
// A log that a later upload of the same week replaced shows under the one that replaced it. Tap a log for its lines.

"use client";

import { useState } from "react";

import type { StockLog, StockLogEntry } from "@/lib/stock/stock-logs";
import { totalsText } from "@/lib/stock/text";
import { weekLabel } from "@/lib/stock/week";

import { LogLines } from "./log-lines";

const day = (at: Date, zone: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: zone }).format(at);

const summary = (log: StockLog) => totalsText({ products: log.products, onHand: log.onHand, sold: log.sold, hasOnHand: true, hasSold: true, skipped: log.skipped });

export function LogList({ logs, zone }: { logs: StockLogEntry[]; zone: string }) {
  const [open, setOpen] = useState<StockLog | null>(null);
  if (logs.length === 0) return <p className="text-ink-muted">No logs yet. The first one you upload shows here.</p>;
  const row = (log: StockLog, isReplaced: boolean) => (
    <li key={log.id} data-log-id={log.id} className={isReplaced ? "ml-4" : ""}>
      <button type="button" onClick={() => setOpen(log)} className="flex min-h-11 w-full flex-col gap-0.5 rounded-lg border border-line-subtle bg-raised p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        <span className={isReplaced ? "text-ink-muted" : "font-semibold text-ink"}>
          {isReplaced ? "Replaced: " : ""}Week of {weekLabel(log.weekStart)}
        </span>
        <span className="text-sm text-ink-muted">
          Sent by {log.submittedByName} {day(log.createdAt, zone)}
        </span>
        <span className="text-sm text-ink-muted tabular-nums">{summary(log)}</span>
      </button>
    </li>
  );
  return (
    <>
      <ul className="flex flex-col gap-2">
        {logs.map((log) => (
          <li key={log.id} className="flex flex-col gap-2">
            <ul className="flex flex-col gap-2">
              {row(log, false)}
              {log.replaced.map((r) => row(r, true))}
            </ul>
          </li>
        ))}
      </ul>
      {open ? <LogLines key={open.id} log={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
