// The planogram list (spec §5.1): fixtures by zone, each zone folded behind an
// arrow with a one-line summary of what needs doing, shown only while folded
// (A1, UX audit U18); each fixture with one state (its published version, else
// a Draft chip, else "Not published") and its due date. The type
// shows only when the name doesn't already say it (U10).

"use client";

import { Printer } from "lucide-react";
import Link from "next/link";

import { LocalTime } from "@/components/time/local-time";
import { useOpenGroups } from "@/components/ui/use-open-groups";
import { ZoneFold } from "@/components/ui/zone-fold";
import { dueLabel } from "@/lib/planograms/dates";
import type { ListGroup, ListItem } from "@/lib/planograms/list";
import { typeHint } from "@/lib/natural-sort";

import { DueBadge } from "./due-badge";

const NO_ZONE = "none";

/** "2 drafts · 1 overdue": what needs doing, or "" when nothing does. */
export function zoneSummary(items: readonly ListItem[], today: string): string {
  const drafts = items.filter((i) => i.hasDraft).length;
  const overdue = items.filter((i) => i.dueDate && dueLabel(i.dueDate, today).overdue).length;
  const parts = [drafts ? `${drafts} ${drafts === 1 ? "draft" : "drafts"}` : null, overdue ? `${overdue} overdue` : null].filter(Boolean);
  return parts.join(" · ");
}

export function PlanogramList({ groups, today, storeKey }: { groups: ListGroup[]; today: string; storeKey: string }) {
  const { isOpen, toggle, canFold } = useOpenGroups({ storeKey, groupIds: groups.map((g) => g.zoneId ?? NO_ZONE) });
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const id = group.zoneId ?? NO_ZONE;
        return (
          <ZoneFold
            key={id}
            title={group.zoneName}
            count={group.items.length}
            summary={isOpen(id) ? undefined : zoneSummary(group.items, today) || undefined}
            open={isOpen(id)}
            canFold={canFold}
            onToggle={() => toggle(id)}
            action={
              group.zoneId ? (
                <Link href={`/print/zones/${group.zoneId}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded px-2 text-sm text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ink">
                  <Printer aria-hidden="true" strokeWidth={1.75} className="size-4" />
                  Print zone
                </Link>
              ) : undefined
            }
          >
            <ul className="mt-1 flex flex-col divide-y divide-line-subtle rounded-lg border border-line-subtle bg-raised">
              {group.items.map((item) => {
                const type = typeHint(item.name, item.typeLabel);
                return (
                  <li key={item.fixtureId}>
                    <Link href={`/planograms/${item.fixtureId}`} className="flex min-h-11 flex-col gap-1 px-4 py-3 md:flex-row md:items-center md:justify-between">
                      <span className="flex flex-col">
                        <span className="font-medium text-ink wrap-break-word">{item.name}</span>
                        {type ? <span className="text-sm text-ink-muted">{type}</span> : null}
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-sm">
                        {item.publishedVersion && item.publishedAt ? (
                          <span className="text-ink-muted">
                            Version {item.publishedVersion} · <LocalTime at={item.publishedAt} />
                            {item.adjustment ? ` · ${item.adjustment === "draft" ? "adjusting" : "adjusted"}` : null}
                          </span>
                        ) : item.hasDraft ? (
                          <span className="rounded border border-line px-2 text-ink">{item.reviewText ?? "Draft"}</span>
                        ) : (
                          <span className="text-ink-muted">Not published</span>
                        )}
                        {item.reviewText && item.publishedVersion ? <span className="rounded border border-line px-2 text-ink">{item.reviewText}</span> : null}
                        {item.dueDate ? <DueBadge dueDate={item.dueDate} today={today} /> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </ZoneFold>
        );
      })}
    </div>
  );
}
