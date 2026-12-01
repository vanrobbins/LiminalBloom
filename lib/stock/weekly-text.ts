// The words on /company's Weekly logs card (0.7.4 spec §5.5). Pure strings.

import { pluralize } from "./text";
import type { WeeklyLogRow } from "./weekly-logs";

/** "Sent Tue by Jo · 318 sold" (the weekday in the store's zone) or "Not sent". */
export function weeklyLogText(row: Pick<WeeklyLogRow, "sent" | "zone">): string {
  if (!row.sent) return "Not sent";
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: row.zone }).format(row.sent.at);
  return `Sent ${day} by ${row.sent.by} · ${row.sent.sold.toLocaleString("en-US")} sold`;
}

/** "2 of 3 stores sent last week's log". */
export function weeklySummary(rows: readonly Pick<WeeklyLogRow, "sent">[]): string {
  const sent = rows.filter((r) => r.sent).length;
  return `${sent} of ${pluralize(rows.length, "store")} sent`;
}
