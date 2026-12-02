// The words for a product's stock history and the "This week's log" card (spec §5.1, §5.1b). Pure strings.

import type { StockMovementRow } from "./history";
import type { ThisWeek } from "./stock-logs";
import { weekLabel } from "./week";

const day = (at: Date, zone: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: zone }).format(at);

/** "Nov 24" for a week's Monday. */
export function weekOf(week: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${week}T00:00:00Z`));
}

/** "Weekly log, week of Nov 24: 6 on hand, 4 sold · Jo" or "12 arrived from Acme · Mon". A size reads "30: 6 on hand". */
export function movementText(m: StockMovementRow, zone: string): string {
  if (m.kind === "allocation") return `${m.delta.toLocaleString("en-US")} arrived from ${m.company ?? "the company"} · ${day(m.createdAt, zone)}`;
  const figures = [m.onHand !== null ? `${m.onHand.toLocaleString("en-US")} on hand` : null, m.sold !== null ? `${m.sold.toLocaleString("en-US")} sold` : null].filter(Boolean).join(", ");
  const size = m.sizeLabel ? `${m.sizeLabel}: ` : "";
  return `Weekly log, week of ${weekOf(m.weekStart ?? "1970-01-05")}: ${size}${figures} · ${m.actorName}${m.replaced ? " (replaced)" : ""}`;
}

/** The card's lines: what is due and who sent it. */
export function thisWeekText(t: ThisWeek, zone: string): { due: string; state: string } {
  return { due: `Due for ${weekLabel(t.week)}`, state: t.sent ? `Sent by ${t.sent.by} ${day(t.sent.at, zone)}` : "Not sent yet" };
}
