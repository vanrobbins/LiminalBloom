// /company's Weekly logs (0.7.4 spec §5.5): for last full week, each store with who sent its stock log and what it sold,
// or "Not sent". For `company.stock` holders; a regional manager's rows are their region's stores.

import { Card } from "@/components/ui/card";
import { weekLabel } from "@/lib/stock/week";
import type { WeeklyLogRow } from "@/lib/stock/weekly-logs";
import { weeklyLogText, weeklySummary } from "@/lib/stock/weekly-text";

export function WeeklyLogsSection({ rows, week }: { rows: WeeklyLogRow[]; week: string }) {
  return (
    <Card compact role="region" aria-labelledby="company-weekly-logs-heading">
      <div className="mb-3">
        <h2 id="company-weekly-logs-heading" className="text-lg font-semibold text-ink">
          Weekly logs
        </h2>
        <p className="text-sm text-ink-muted">
          {weekLabel(week)}
          {rows.length > 0 ? ` · ${weeklySummary(rows)}` : ""}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-ink-muted">No stores yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-subtle">
          {rows.map((row) => (
            <li key={row.storeId} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
              <span className="min-w-0 wrap-break-word text-ink">
                <span className="font-medium">{row.storeName}</span>
                {row.regionName ? <span className="text-ink-muted"> · {row.regionName}</span> : null}
              </span>
              <span className={row.sent ? "text-ink" : "text-ink-muted"}>{weeklyLogText(row)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
