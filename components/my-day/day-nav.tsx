// Previous day, Today, next day (0.8.3 spec §6): plain links to `/my-day?day=`; Today is the bare address.

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { addDays, dayLabel } from "@liminal-bloom/scheduler/time";

const BTN = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-line-strong px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export const myDayHref = (day: string, today: string) => (day === today ? "/my-day" : `/my-day?day=${day}`);

export function DayNav({ day, today }: { day: string; today: string }) {
  return (
    <nav aria-label="Day" className="flex items-center gap-2">
      <Link href={myDayHref(addDays(day, -1), today)} className={BTN} aria-label="Previous day">
        <ChevronLeft aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Link>
      <h2 className="min-w-0 flex-1 text-center font-medium">
        {dayLabel(day)}
        {day === today ? <span className="ml-2 text-sm font-normal text-ink-muted">Today</span> : null}
      </h2>
      {day !== today ? (
        <Link href="/my-day" className={BTN}>
          Today
        </Link>
      ) : null}
      <Link href={myDayHref(addDays(day, 1), today)} className={BTN} aria-label="Next day">
        <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Link>
    </nav>
  );
}
