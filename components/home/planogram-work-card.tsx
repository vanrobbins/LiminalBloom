// Card 2, "Planograms to finish" (0.7.0.6 spec section 4): planograms with a draft or a due date,
// in the order `planogramWork` gave. Rows link to the planogram; a row's link name carries its
// state and due date, so a screen reader hears what the eyes see.

import { LayoutPanelTop } from "lucide-react";
import Link from "next/link";

import { DueBadge } from "@/components/planograms/due-badge";
import { typeHint } from "@/lib/natural-sort";
import { dueLabel } from "@/lib/planograms/dates";
import type { PlanogramWork, PlanogramWorkRow } from "@/lib/home/types";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

/** The state word the /planograms list uses; a draft is the work, so it wins over the published version, and a Quick Adjust draft over the version it adjusts. */
function stateWord(row: PlanogramWorkRow): string {
  if (row.hasDraft) return "Draft";
  if (row.adjustment === "draft") return "Adjusting";
  return row.publishedVersion ? `Version ${row.publishedVersion}` : "Not published";
}

/** `canDraft`: the viewer holds planograms.draft, so a Quick Adjust draft has an adjust page for them; a publisher without it goes to the planogram. */
export function PlanogramWorkCard({ work, canDraft }: { work: PlanogramWork; canDraft: boolean }) {
  return (
    <HomeCard title={CARD_TITLE.planograms} icon={LayoutPanelTop} seeAll={{ href: "/planograms", page: "planograms", more: work.total - work.rows.length }} className="md:col-span-2">
      <ul className="flex flex-col divide-y divide-line-subtle">
        {work.rows.map((row) => {
          const type = typeHint(row.name, row.typeLabel);
          // A Quick Adjust draft alone opens the adjust page for a drafter; with a monthly draft too, or for a publisher who can't draft, the row keeps the planogram (its page lines reach the adjustment).
          const adjusting = row.adjustment === "draft" && !row.hasDraft;
          const adjustOnly = adjusting && canDraft;
          const alsoAdjusting = row.adjustment === "draft" && row.hasDraft;
          const label = [row.name, type, stateWord(row), alsoAdjusting ? "Adjusting" : null, row.dueDate ? dueLabel(row.dueDate, work.today).text : null].filter(Boolean).join(", ");
          return (
            <li key={row.fixtureId}>
              <Link href={`/planograms/${row.fixtureId}${adjustOnly ? "/adjust" : ""}`} aria-label={label} className="flex min-h-11 items-center gap-2 py-2 motion-safe:active:bg-line-subtle">
                <span className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <span className="flex flex-col">
                  <span className="font-medium text-ink wrap-break-word">{row.name}</span>
                  {type ? <span className="text-sm text-ink-muted">{type}</span> : null}
                </span>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  {row.hasDraft || adjusting ? <span className="rounded border border-line px-2 text-ink">{stateWord(row)}</span> : <span className="text-ink-muted">{stateWord(row)}</span>}
                  {alsoAdjusting ? <span className="rounded border border-line px-2 text-ink">Adjusting</span> : null}
                  {row.dueDate ? <DueBadge dueDate={row.dueDate} today={work.today} /> : null}
                </span>
                </span>
                <RowChevron />
              </Link>
            </li>
          );
        })}
      </ul>
    </HomeCard>
  );
}
