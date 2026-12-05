// /my-day (0.8.3 spec §6): the viewer's own day, read-only except the task checkboxes D5 adds.

import Link from "next/link";

import type { MyDayView } from "@/lib/my-day/types";
import { formatMinutes } from "@liminal-bloom/scheduler/time";

import { BlockCard } from "./block-card";
import { DayNav } from "./day-nav";
import { NextDayLine } from "./next-day-line";
import { NotScheduledList } from "./not-scheduled-list";

export function MyDayScreen({ view, viewerId, canManage }: { view: MyDayView; viewerId: string; canManage: boolean }) {
  const { day, today } = view;
  return (
    <div className="flex flex-col gap-4">
      <DayNav day={day} today={today} />
      <Link href={`/schedule?view=day&day=${day}`} className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        Full schedule
      </Link>
      {view.onDay ? (
        <>
          {view.priorities ? <p className="wrap-break-word">{view.priorities}</p> : null}
          {view.arrivesAt !== null ? <p className="text-sm text-ink-muted">You arrive at {formatMinutes(view.arrivesAt)}.</p> : null}
          {view.blocks.length > 0 ? (
            <ol aria-label="Blocks" className="flex flex-col gap-3">
              {view.blocks.map((b) => (
                <BlockCard key={b.id} block={b} today={today} viewerId={viewerId} canManage={canManage} />
              ))}
            </ol>
          ) : (
            <p className="text-ink-muted">You are on the schedule, with no blocks yet.</p>
          )}
        </>
      ) : (
        <div>
          <p>{day === today ? "You are not on the schedule today." : "You are not on the schedule this day."}</p>
          <NextDayLine next={view.next} today={today} />
        </div>
      )}
      <NotScheduledList tasks={view.unscheduled} today={today} />
    </div>
  );
}
