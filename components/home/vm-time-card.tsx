// "VM time" (0.8.2 spec §6.6, `schedule.edit`): the open tasks and planograms due soon with no VM time yet, five rows at
// most, then a way to the schedule. With no schedule day this week it says so. Read-only: rows are links, no buttons.

import { CalendarDays } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { VmTimeWork } from "@/lib/home/types";
import { dueText } from "@/lib/tasks/words";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const SHOWN = 5;

export function VmTimeCard({ work, canTask }: { work: VmTimeWork; canTask: boolean }) {
  const rows = [
    ...work.tasks.map((t) => ({ key: `t-${t.id}`, href: `/tasks?open=${t.id}`, title: t.title, meta: [dueText(t.dueDate, work.today), t.assignee] })),
    ...work.planograms.map((p) => ({ key: `p-${p.planogramId}`, href: canTask ? `/tasks/new?fixture=${p.fixtureId}` : null, title: p.name, meta: [dueText(p.dueDate, work.today), "No task yet"] })),
  ].slice(0, SHOWN);

  return (
    <HomeCard title={CARD_TITLE.vmTime} icon={CalendarDays}>
      {work.total > 0 ? <p className="text-sm text-ink-muted">{`${work.total} due with no VM time`}</p> : <p className="text-sm text-ink-muted">Nothing scheduled this week.</p>}
      {rows.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line-subtle">
          {rows.map((row) => (
            <li key={row.key}>
              {row.href ? (
                <Link href={row.href} className="flex min-h-11 items-center gap-2 py-2 motion-safe:active:bg-line-subtle">
                  <RowText title={row.title} meta={row.meta} />
                  <RowChevron />
                </Link>
              ) : (
                <div className="flex min-h-11 items-center gap-2 py-2">
                  <RowText title={row.title} meta={row.meta} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="secondary" asChild className="mt-2">
        <Link href="/schedule">Open the schedule</Link>
      </Button>
    </HomeCard>
  );
}

function RowText({ title, meta }: { title: string; meta: (string | null)[] }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col justify-center">
      <span className="font-medium text-ink wrap-break-word">{title}</span>
      <span className="text-sm text-ink-muted wrap-break-word">{meta.filter(Boolean).join(" · ")}</span>
    </span>
  );
}
