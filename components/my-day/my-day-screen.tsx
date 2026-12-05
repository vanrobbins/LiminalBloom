// /my-day (0.8.3 spec §6): the viewer's own day, read-only except the task checkboxes D5 adds.

import Link from "next/link";
import { Fragment } from "react";

import { andList } from "@/lib/my-day/words";
import type { MyDayView } from "@/lib/my-day/types";
import { formatMinutes } from "@liminal-bloom/scheduler/time";

import { BlockCard } from "./block-card";
import { DayNav } from "./day-nav";
import { NextDayLine } from "./next-day-line";
import { NotScheduledList } from "./not-scheduled-list";

export function MyDayScreen({ view, viewerId, canManage }: { view: MyDayView; viewerId: string; canManage: boolean }) {
  const { day, today } = view;
  const working = andList([...view.coworkers, ...(view.wholeTeam ? ["the whole team"] : [])]);
  return (
    <div className="flex flex-col gap-4">
      <DayNav day={day} today={today} />
      <Link href={`/schedule?view=day&day=${day}`} className="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        Full schedule
      </Link>
      {view.onDay ? (
        <>
          {view.priorities ? <p className="wrap-break-word">{view.priorities}</p> : null}
          {view.arrivesAt !== null ? <p className="text-sm text-ink-muted">Arrives {formatMinutes(view.arrivesAt)}</p> : null}
          {working ? <p className="text-sm text-ink-muted wrap-break-word">Working with {working}</p> : null}
          {view.blocks.length > 0 ? (
            <ol aria-label="Blocks" className="flex flex-col gap-3">
              {view.blocks.map((b, i) => {
                const prev = view.blocks[i - 1];
                return (
                  <Fragment key={b.id}>
                    {prev && b.startsAt - prev.endsAt >= 30 ? <li className="text-center text-sm text-ink-muted">Back at {formatMinutes(b.startsAt)}</li> : null}
                    <BlockCard block={b} today={today} viewerId={viewerId} canManage={canManage} />
                  </Fragment>
                );
              })}
            </ol>
          ) : (
            <p className="text-ink-muted">You are on the schedule, with no blocks yet.</p>
          )}
        </>
      ) : (
        <div>
          <p>{day === today ? "You're not on the VM schedule today." : "You're not on the VM schedule this day."}</p>
          <NextDayLine next={view.next} today={today} />
        </div>
      )}
      <NotScheduledList tasks={view.unscheduled} today={today} />
    </div>
  );
}
