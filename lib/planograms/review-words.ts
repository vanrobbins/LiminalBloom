// The words of the review queue (0.7.5 spec §2, §4, §5), pure so the screens and tests share them.
// People see "Send for review", "Waiting for review", "Changes requested", "Withdraw"; never "submission", "round", "approve".

import { formatDay } from "./dates";

/** A note's longest length: the database check, the actions and the dialogs' counters. Here, not in review.ts, so client components can import it. */
export const NOTE_MAX = 300;

/** The shape these helpers read from a review round (a subset of review.ts's Round, so this file stays client-safe). */
export type RoundWords = {
  state: "waiting" | "changes_requested" | "withdrawn" | "published" | "ended";
  sentByName: string;
  sentNote: string | null;
  decidedByName: string | null;
  decidedNote: string | null;
  /** The draft the round belonged to is gone: its note no longer shows over a fresh draft. */
  draftEnded?: boolean;
  /** The version a publish made (planogram rounds only). */
  publishedNumber?: number | null;
  createdAt: Date;
};

const dayOf = (at: Date) => formatDay(at.toISOString().slice(0, 10));

/** "just now", "5 min ago", "2 h ago", "3 d ago"; a week or older reads as a date ("Nov 24"). */
export function agoText(at: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days} d ago` : dayOf(at);
}

/** The round a screen shows for a draft (rounds newest first): the one waiting, or the last one sent back while the draft still exists; otherwise none. */
export function shownRound<T extends { state: RoundWords["state"]; draftEnded?: boolean }>(rounds: readonly T[], hasDraft: boolean): T | null {
  const latest = rounds[0];
  if (!latest) return null;
  return latest.state === "waiting" || (latest.state === "changes_requested" && hasDraft && !latest.draftEnded) ? latest : null;
}

/** First line of a note, for a list row. */
export const firstLine = (note: string | null): string | null => note?.split("\n")[0]?.trim() || null;

const quoted = (note: string | null) => (note ? ` · '${note}'` : "");
const noted = (note: string | null) => (note ? ` · ${note}` : "");

/** A row's state in place of "Draft": null when no round applies (withdrawn, published and ended rounds say nothing). */
export function rowStateText(round: RoundWords | null, now: Date): string | null {
  if (!round) return null;
  if (round.state === "waiting") return `Waiting for review · ${round.sentByName}, ${agoText(round.createdAt, now)}`;
  if (round.state === "changes_requested") return `Changes requested · ${round.decidedByName ?? "a reviewer"}`;
  return null;
}

/** The banner over the editor or adjust page: sent for review, or sent back, with the note when there is one. */
export function bannerText(round: RoundWords | null, now: Date): string | null {
  if (!round) return null;
  if (round.state === "waiting") return `Sent for review by ${round.sentByName}, ${agoText(round.createdAt, now)}${quoted(round.sentNote)}`;
  if (round.state === "changes_requested") return `Changes requested by ${round.decidedByName ?? "a reviewer"}${quoted(round.decidedNote)}`;
  return null;
}

/** History, first line of a round: "Sent by Jo · Nov 30 · note". */
export const sentLine = (round: RoundWords): string => `Sent by ${round.sentByName} · ${dayOf(round.createdAt)}${noted(round.sentNote)}`;

/** History, second line: how the round ended; null while it is waiting. A publish says the version it made (a Quick Adjust's has none). */
export function outcomeLine(round: RoundWords): string | null {
  const number = round.publishedNumber ?? null;
  const by = round.decidedByName ?? "a reviewer";
  switch (round.state) {
    case "waiting":
      return null;
    case "changes_requested":
      return `Changes requested by ${by}${noted(round.decidedNote)}`;
    case "published":
      return number !== null ? `Published as version ${number}` : `Published by ${by}`;
    case "withdrawn":
      return `Withdrawn by ${by}`;
    case "ended":
      return "Ended: a new version was published";
  }
}

/** The reply a locked write gets (spec 4.2): who sent the draft and when, plus words ready to show. `at` is an ISO string so it crosses the action boundary. */
export type InReviewReply = { status: "in-review"; by: string; at: string; message: string };

export const savingInReviewText = (by: string) => `Sent for review by ${by}. It can't change until it's reviewed or withdrawn.`;
export const WITHDRAW_FIRST = "Withdraw it from review first.";
export const DRAFT_CHANGED_TEXT = "The draft changed. Check it, then send again.";
export const NO_PUBLISHER_TEXT = "No one here can publish yet. A manager can give a role 'Publish planograms'.";

export const inReviewReply = (open: { by: string; at: Date }, message: string): InReviewReply => ({ status: "in-review", by: open.by, at: open.at.toISOString(), message });

/** "Already published by Sam", "Already sent back by Sam": what a reviewer who lost the race is told. */
export function alreadyDecidedText(state: RoundWords["state"], by: string | null): string {
  const who = by ? ` by ${by}` : "";
  switch (state) {
    case "published":
      return `Already published${who}`;
    case "changes_requested":
      return `Already sent back${who}`;
    case "withdrawn":
      return `Already withdrawn${who}`;
    case "ended":
      return "A new version was published meanwhile";
    case "waiting":
      return "Still waiting for review";
  }
}
