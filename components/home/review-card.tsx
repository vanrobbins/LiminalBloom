// "Waiting for review" (0.7.5 spec §5.3), for publishers: the oldest few sent drafts, the count, and a way to the whole
// queue on /planograms. Hides at zero (shownCards).

import { ClipboardCheck } from "lucide-react";
import Link from "next/link";

import { kindWord, reviewHref } from "@/components/planograms/review-queue";
import type { ReviewWork } from "@/lib/home/types";
import { agoText } from "@/lib/planograms/review-words";

import { CARD_TITLE } from "@/lib/home/card-text";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

export function ReviewCard({ work }: { work: ReviewWork }) {
  return (
    <HomeCard title={CARD_TITLE.review} icon={ClipboardCheck} seeAll={{ href: "/planograms#review", page: "on Planograms", more: work.total - work.rows.length }}>
      <p className="text-sm text-ink-muted">{work.total === 1 ? "1 draft waiting" : `${work.total} drafts waiting`}</p>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {work.rows.map((row) => (
          <li key={row.id}>
            <Link href={reviewHref(row)} className="flex min-h-11 items-center gap-2 py-2 motion-safe:active:bg-line-subtle">
              <span className="flex min-w-0 flex-1 flex-col justify-center">
              <span className="font-medium text-ink wrap-break-word">{row.fixtureName}</span>
              <span className="text-sm text-ink-muted">
                {kindWord(row.kind)} · {row.sentByName}, {agoText(row.createdAt, work.now)}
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
