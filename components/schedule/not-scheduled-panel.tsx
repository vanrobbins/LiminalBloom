// "Not scheduled yet" (spec §6.5, editors only): open tasks due soon that no block covers, and planograms due with no
// task. Up to five rows, "+ N more" expands in place; the panel folds, and that is remembered on this device.

"use client";

import Link from "next/link";
import { useState } from "react";

import { Fold } from "@/components/ui/fold";
import { useOpenGroups } from "@/components/ui/use-open-groups";
import type { Coverage } from "@/lib/schedule/coverage";
import { dueLabel } from "@/lib/planograms/dates";

const SHOWN = 5;
const LINK = "inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink";

type NotScheduledPanelProps = { coverage: Coverage; today: string; canManageTasks: boolean; userId: string };

export function NotScheduledPanel({ coverage, today, canManageTasks, userId }: NotScheduledPanelProps) {
  const [all, setAll] = useState(false);
  // The groups hook remembers what is open; this panel starts open, so it remembers when it was folded.
  const groups = useOpenGroups({ storeKey: `schedule:${userId}`, groupIds: ["folded"], keepLoneOpen: false });
  const rows = [
    ...coverage.tasks.map((t) => ({
      key: t.id,
      text: `${t.title} · ${dueLabel(t.dueDate, today).text} · ${t.assignee}`,
      href: `/tasks?open=${t.id}` as string | null,
    })),
    ...coverage.planograms.map((p) => ({
      key: p.planogramId,
      text: `${p.name} · ${dueLabel(p.dueDate, today).text} · No task yet`,
      href: canManageTasks ? `/tasks/new?fixture=${p.fixtureId}` : null,
    })),
  ];
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);

  return (
    <Fold title="Not scheduled yet" summary={String(rows.length)} open={!groups.isOpen("folded")} onToggle={() => groups.toggle("folded")}>
      <ul className="flex flex-col text-sm">
        {shown.map((row) => (
          <li key={row.key} className="border-t border-line-subtle first:border-t-0">
            {row.href ? (
              <Link href={row.href} className={LINK}>
                {row.text}
              </Link>
            ) : (
              <span className="inline-flex min-h-11 items-center">{row.text}</span>
            )}
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && !all ? (
        <button type="button" onClick={() => setAll(true)} className={`${LINK} self-start text-sm`}>
          + {rows.length - SHOWN} more
        </button>
      ) : null}
    </Fold>
  );
}
