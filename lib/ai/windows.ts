// The store's day, week and month for AI limits and usage (0.8.7 spec §4.2). JS settles the three dates in the store's zone; SQL turns a
// date into that zone's midnight (`(date)::timestamp at time zone zone`), which is DST-correct. No server imports.

import { sql } from "drizzle-orm";

import { currentWeek } from "@/lib/stock/week";
import { storeToday } from "@/lib/time/format";

export type Windows = { zone: string; today: string; tomorrow: string; weekStart: string; monthStart: string };

const nextDay = (iso: string) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

export function windowsAt(zone: string, now: Date): Windows {
  const today = storeToday(zone, now);
  return { zone, today, tomorrow: nextDay(today), weekStart: currentWeek(zone, now), monthStart: `${today.slice(0, 7)}-01` };
}

/** The instant a store-zone date starts, as SQL. */
export const midnight = (iso: string, zone: string) => sql`((${iso}::date)::timestamp at time zone ${zone})`;
