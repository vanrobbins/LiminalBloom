// Minutes and dates in words. Slots are wall-clock minutes in the store's zone, so none of this uses Date
// arithmetic on slots; day maths runs on UTC midnights only to count calendar days.

import { DAY_MINUTES, STEP_MINUTES } from "./limits";

const DAY_MS = 86_400_000;
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
const format = (d: Date) => d.toISOString().slice(0, 10);

/** True for a whole number of minutes on a 5-minute step between 0 and 1440. */
export function isStep(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= DAY_MINUTES && minutes % STEP_MINUTES === 0;
}

function parts(minutes: number): { hour: number; minute: number; meridiem: "AM" | "PM" } {
  const wrapped = minutes % DAY_MINUTES;
  const hour24 = Math.floor(wrapped / 60);
  return { hour: hour24 % 12 === 0 ? 12 : hour24 % 12, minute: wrapped % 60, meridiem: hour24 < 12 ? "AM" : "PM" };
}

/** 450 -> "7:30 AM"; 0 and 1440 -> "12:00 AM". */
export function formatMinutes(minutes: number): string {
  const p = parts(minutes);
  return `${p.hour}:${String(p.minute).padStart(2, "0")} ${p.meridiem}`;
}

/** "7:00–7:30 AM", or "11:30 AM–12:00 PM" across noon. */
export function formatRange(startsAt: number, endsAt: number): string {
  const a = parts(startsAt);
  const b = parts(endsAt);
  const start = `${a.hour}:${String(a.minute).padStart(2, "0")}`;
  return a.meridiem === b.meridiem ? `${start}–${formatMinutes(endsAt)}` : `${formatMinutes(startsAt)}–${formatMinutes(endsAt)}`;
}

/** The value of an `<input type="time">` ("07:30") to minutes; null when it isn't one. */
export function fromTimeInput(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? minutes : null;
}

/** 450 -> "07:30". */
export function toTimeInput(minutes: number): string {
  const wrapped = minutes % DAY_MINUTES;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

/** A real "YYYY-MM-DD". */
export function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && format(parse(value)) === value;
}

export function addDays(iso: string, days: number): string {
  return format(new Date(parse(iso).getTime() + days * DAY_MS));
}

/** The Monday of the week a date falls in (Sunday belongs to the week before). */
export function weekStartOf(iso: string): string {
  return addDays(iso, -((parse(iso).getUTCDay() + 6) % 7));
}

/** The seven dates of a week, Monday first. */
export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** "Tue, Dec 9". */
export function dayLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(parse(iso));
}

/** The store's wall-clock minutes after midnight right now (midnight is 0), read in `timeZone`. */
export function nowMinutes(timeZone: string, now: Date = new Date()): number {
  const found = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(now);
  const at = (type: string) => Number(found.find((p) => p.type === type)?.value ?? 0);
  return (at("hour") % 24) * 60 + at("minute");
}
