// When the viewer is not on the shown day: their next day on the schedule, if any (0.8.3 spec §6).

import Link from "next/link";

import type { NextVmDay } from "@/lib/my-day/types";
import { dayLabel, formatMinutes } from "@liminal-bloom/scheduler/time";

import { myDayHref } from "./day-nav";

export function NextDayLine({ next, today }: { next: NextVmDay | null; today: string }) {
  if (!next) return <p className="text-ink-muted">Nothing on the schedule for you in the next two weeks.</p>;
  return (
    <p className="text-ink-muted">
      Your next day is{" "}
      <Link href={myDayHref(next.day, today)} className="text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
        {dayLabel(next.day)}
      </Link>
      {next.startsAt !== null ? (
        <>
          , starting at <span className="whitespace-nowrap">{formatMinutes(next.startsAt)}</span>
        </>
      ) : null}
      .
    </p>
  );
}
