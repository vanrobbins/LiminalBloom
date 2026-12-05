// "My Day" (0.8.3 spec §4.5, gate `view`): today's blocks one line each, up to five, with the open-task count and a Now
// marker, then a link to the page. Read-only: links only, no checkboxes. It hides for a viewer with no block today.

import { formatRange } from "@liminal-bloom/scheduler/time";
import { Sun } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { MyDayHub } from "@/lib/my-day/queries";
import { withWords } from "@/lib/my-day/words";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";

const SHOWN = 5;

export function MyDayCard({ hub }: { hub: MyDayHub }) {
  const rows = hub.blocks.slice(0, SHOWN);
  return (
    <HomeCard title={CARD_TITLE.myDay} icon={Sun}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {rows.map((b) => (
          <li key={b.id} className="flex min-h-11 flex-col justify-center py-2">
            <span className="font-medium text-ink wrap-break-word">
              {formatRange(b.startsAt, b.endsAt)} · {b.label}
              {b.now ? <span className="ml-2 rounded-sm border border-line-strong px-1.5 text-xs font-normal text-ink-muted">Now</span> : null}
            </span>
            <span className="text-sm text-ink-muted wrap-break-word">
              {[withWords(b), b.openTasks > 0 ? `${b.openTasks} ${b.openTasks === 1 ? "task" : "tasks"}` : null].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>
      {hub.blocks.length > SHOWN ? <p className="text-sm text-ink-muted">{`${hub.blocks.length - SHOWN} more today`}</p> : null}
      {hub.unscheduled > 0 ? <p className="text-sm text-ink-muted">{`Not on the schedule: ${hub.unscheduled}`}</p> : null}
      <Button variant="secondary" asChild className="mt-2">
        <Link href="/my-day">Open My Day</Link>
      </Button>
    </HomeCard>
  );
}
