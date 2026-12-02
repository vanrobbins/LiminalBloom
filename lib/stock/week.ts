// Weeks of the stock log: Monday to Sunday, in the store's time zone (spec §4.1 step 1).
// A week is its Monday as "YYYY-MM-DD".

import { storeToday } from "@/lib/time/format";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

const DAY = 86_400_000;
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const format = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  return format(new Date(parse(iso).getTime() + days * DAY));
}

/** The Monday of the week a date falls in. */
export function weekStartOf(iso: string): string {
  const weekday = parse(iso).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((weekday + 6) % 7));
}

/** The current week's Monday in the store's zone. */
export function currentWeek(zone: string, now: Date = new Date()): string {
  return weekStartOf(storeToday(zone, now));
}

/** The default: the last full week (Monday to Sunday) before this one. */
export function lastFullWeek(zone: string, now: Date = new Date()): string {
  return addDays(currentWeek(zone, now), -7);
}

/** A real Monday that is not after the current week. */
export function isValidWeek(week: string, zone: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return false;
  const d = parse(week);
  if (Number.isNaN(d.getTime()) || format(d) !== week) return false;
  return d.getUTCDay() === 1 && week <= currentWeek(zone, now);
}

/** Weeks to pick from, newest first, starting with the last full week. */
export function weekChoices(zone: string, now: Date = new Date(), count = 12): string[] {
  const first = lastFullWeek(zone, now);
  return Array.from({ length: count }, (_, i) => addDays(first, -7 * i));
}

/** "Nov 23–29", or "Nov 30–Dec 6" across a month. */
export function weekLabel(week: string): string {
  const start = parse(week);
  const end = parse(addDays(week, 6));
  const month = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(d);
  const sameMonth = start.getUTCMonth() === end.getUTCMonth();
  return `${month(start)} ${start.getUTCDate()}–${sameMonth ? "" : `${month(end)} `}${end.getUTCDate()}`;
}

/** The week's first day alone: "Nov 23". */
export function weekStartLabel(week: string): string {
  const start = parse(week);
  return `${new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(start)} ${start.getUTCDate()}`;
}

/** The zone most stores are in (ties go to the first seen), for a heading over rows that each use their own; the default with no rows. */
export function commonZone(zones: string[]): string {
  const counts = new Map<string, number>();
  for (const z of zones) counts.set(z, (counts.get(z) ?? 0) + 1);
  return [...counts].reduce<[string, number] | null>((best, entry) => (best === null || entry[1] > best[1] ? entry : best), null)?.[0] ?? DEFAULT_TIMEZONE;
}
