// A `?day=` / `?week=` value: a real date within years 1900-9000, so day arithmetic never leaves the Date range.

import { isDate } from "@liminal-bloom/scheduler/time";

export function isUrlDate(value: string): boolean {
  const year = Number(value.slice(0, 4));
  return isDate(value) && year >= 1900 && year <= 9000;
}
