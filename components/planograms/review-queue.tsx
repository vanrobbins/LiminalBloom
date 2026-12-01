// "Waiting for review" on /planograms (0.7.5 spec §5.1), for publishers: what has been sent, oldest first. `/planograms#review`
// lands here (the palette and the Hub card link to it). A server component: the caller reads the rounds and passes the now
// the ages are judged against. Hidden when nothing waits.

import Link from "next/link";

import type { WaitingReview } from "@/lib/planograms/review";
import { agoText, firstLine } from "@/lib/planograms/review-words";

export const kindWord = (kind: WaitingReview["kind"]) => (kind === "planogram" ? "Planogram" : "Quick Adjust");
export const reviewHref = (row: Pick<WaitingReview, "fixtureId" | "kind">) => `/planograms/${row.fixtureId}${row.kind === "adjustment" ? "/adjust" : ""}`;

export function ReviewQueue({ rows, now }: { rows: readonly WaitingReview[]; now: Date }) {
  if (rows.length === 0) return null;
  return (
    <section id="review" aria-labelledby="review-heading" data-testid="review-queue" className="mb-4 scroll-mt-4">
      <h2 id="review-heading" className="text-base font-semibold text-ink">
        Waiting for review <span className="font-normal text-ink-muted">({rows.length})</span>
      </h2>
      <ul className="mt-1 flex flex-col divide-y divide-line-subtle rounded-lg border border-line-subtle bg-raised">
        {rows.map((row) => {
          const note = firstLine(row.sentNote);
          return (
            <li key={row.id}>
              <Link href={reviewHref(row)} data-testid="review-row" className="flex min-h-11 flex-col gap-0.5 px-4 py-3">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-ink wrap-break-word">{row.fixtureName}</span>
                  <span className="text-sm text-ink-muted">{kindWord(row.kind)}</span>
                </span>
                <span className="text-sm text-ink-muted">
                  {row.sentByName}, {agoText(row.createdAt, now)}
                </span>
                {note ? <span className="text-sm text-ink wrap-break-word">{note}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
