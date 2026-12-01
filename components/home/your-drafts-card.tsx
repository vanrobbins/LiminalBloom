// "Your drafts" (0.7.5 spec §5.3), for drafters who sent something: where each of their sent drafts stands, so a sender
// learns the outcome (nothing reaches them outside the app). Hides when empty (shownCards).

import { Send } from "lucide-react";
import Link from "next/link";

import { kindWord, reviewHref } from "@/components/planograms/review-queue";
import type { DraftRow } from "@/lib/home/types";

import { HomeCard } from "./home-card";

export function YourDraftsCard({ rows }: { rows: DraftRow[] }) {
  return (
    <HomeCard title="Your drafts" icon={Send}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={reviewHref(row)} className="flex min-h-11 flex-col justify-center py-2">
              <span className="font-medium text-ink wrap-break-word">{row.fixtureName}</span>
              <span className="text-sm text-ink-muted">
                {row.kind === "adjustment" ? `${kindWord(row.kind)} · ` : ""}
                {row.status}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeCard>
  );
}
