// Hub "Your drafts" (0.7.5 spec §5.3): the viewer's own rounds that are still news to them. Pure, so the rule is tested
// without a database. A round is news while it waits, or came back with changes requested in the last 14 days and has
// not been sent again since (`resent`: a newer round exists for the same planogram or Quick Adjust draft).

import type { DraftRow } from "./types";

export const DRAFTS_WINDOW_DAYS = 14;
export const DRAFTS_SHOWN = 5;

/** A round of the viewer's, as the query reads it. */
export type OwnRound = {
  id: string;
  fixtureId: string;
  fixtureName: string;
  kind: "planogram" | "adjustment";
  state: "waiting" | "changes_requested" | "withdrawn" | "published" | "ended";
  decidedByName: string | null;
  decidedAt: Date | null;
  createdAt: Date;
  resent: boolean;
  /** The draft it belonged to was published or discarded. */
  draftEnded: boolean;
};

/** The earliest `decided_at` that still counts; the query uses it too, so old rows are not read. */
export const draftsCutoff = (now: Date): Date => new Date(now.getTime() - DRAFTS_WINDOW_DAYS * 86_400_000);

/** "Waiting for review" or "Changes requested · Sam". */
export const draftStatus = (round: Pick<OwnRound, "state" | "decidedByName">): string =>
  round.state === "waiting" ? "Waiting for review" : `Changes requested · ${round.decidedByName ?? "a reviewer"}`;

export function yourDrafts(rounds: readonly OwnRound[], now: Date): DraftRow[] {
  const cutoff = draftsCutoff(now).getTime();
  return rounds
    .filter((r) => r.state === "waiting" || (r.state === "changes_requested" && !r.resent && !r.draftEnded && r.decidedAt !== null && r.decidedAt.getTime() >= cutoff))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, DRAFTS_SHOWN)
    .map((r) => ({ id: r.id, fixtureId: r.fixtureId, fixtureName: r.fixtureName, kind: r.kind, status: draftStatus(r) }));
}
