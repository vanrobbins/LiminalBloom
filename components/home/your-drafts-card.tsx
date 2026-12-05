// "Your drafts" (0.7.5 spec §5.3), for drafters who sent something: where each of their sent drafts stands, so a sender
// learns the outcome (nothing reaches them outside the app). Hides when empty (shownCards).

import { Send } from "lucide-react";
import Link from "next/link";

import { kindWord, reviewHref } from "@/components/planograms/review-queue";
import type { DraftRow } from "@/lib/home/types";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

export function YourDraftsCard({ rows }: { rows: DraftRow[] }) {
  return (
    <HomeCard title={CARD_TITLE.drafts} icon={Send}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={reviewHref(row)} className="flex min-h-11 items-center gap-2 py-2 motion-safe:active:bg-line-subtle">
              <span className="flex min-w-0 flex-1 flex-col justify-center">
              <span className="font-medium text-ink wrap-break-word">{row.fixtureName}</span>
              <span className="text-sm text-ink-muted">
                {row.kind === "adjustment" ? `${kindWord(row.kind)} · ` : ""}
                {row.status}
              </span>
              </span>
              <RowChevron />
            </Link>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
