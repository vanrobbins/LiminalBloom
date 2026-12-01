"use server";

// Review actions (0.7.5 spec §4, §6): send a draft for review, send it back, withdraw it, read its history.
// Drafters send and withdraw their own; publishers send back and withdraw any, and never send (they publish).
// Input is parsed here; the store comes from the session, never the request (CODESTYLE rule 8).

import { z } from "zod";

import { can } from "@/lib/access/can";
import { requireSwitchForAction } from "@/lib/current-member";
import { previewPublish, type Preview } from "@/lib/planograms/publish";
import { loadPlanogram } from "@/lib/planograms/queries";
import { draftIssues } from "@/lib/planograms/rules";
import { scopeFor } from "@/lib/planograms/write-core";
import { storeHasPublisher } from "@/lib/planograms/review-publishers";
import { NOTE_MAX, requestChanges, reviewById, reviewHistory, sendForReview, withdrawReview, type DecideOutcome, type Round } from "@/lib/planograms/review";
import { alreadyDecidedText, DRAFT_CHANGED_TEXT, NO_PUBLISHER_TEXT } from "@/lib/planograms/review-words";
import { versionInput } from "@/lib/planograms/schemas";

export type SendReply =
  | { status: "sent"; id: string; version: number; at: string; noPublisher: boolean; message?: string }
  | { status: "already-waiting"; message: string; round: Round | null }
  | { status: "refused"; message: string }
  | { status: "forbidden"; message: string };
export type DecideReply = { status: "saved" } | { status: "refused"; message: string } | { status: "forbidden"; message: string };

const NOT_ALLOWED_DRAFT = "Your role can't send planograms for review.";
const NOT_ALLOWED_PUBLISH = "Your role can't review planograms.";
const NOT_ALLOWED_WITHDRAW = "Only the sender or a publisher can withdraw it.";
const PUBLISH_YOURSELF = "You can publish this yourself.";
const FIX_FIRST = "Fix the marked placements before sending.";
const RELOAD = "Couldn't save that. Reload and try again.";
const GONE = "This review is no longer there.";
const isId = (id: string) => z.uuid().safeParse(id).success;
const noteInput = z.string().max(NOTE_MAX);

export async function sendForReviewAction(fixtureId: string, adjustmentId: string | null, expectedVersion: number, note: string): Promise<SendReply> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_DRAFT };
  const { activeStoreId, user } = check.member;
  // Publishers publish; nobody reviews their own round.
  if (can(check.member, "planograms.publish")) return { status: "refused", message: PUBLISH_YOURSELF };
  const text = noteInput.safeParse(note ?? "");
  if (!isId(fixtureId) || (adjustmentId !== null && !isId(adjustmentId)) || !versionInput.safeParse(expectedVersion).success || !text.success) return { status: "refused", message: RELOAD };
  // The same check a publish makes: a draft with problems can't be published, and while it waits nobody can fix it.
  if (adjustmentId === null) {
    const scope = await scopeFor(activeStoreId, fixtureId);
    const { draft } = await loadPlanogram(activeStoreId, fixtureId);
    if (scope && draft && draftIssues(draft.placements, scope.faces).size > 0) return { status: "refused", message: FIX_FIRST };
  }
  const result = await sendForReview(activeStoreId, fixtureId, adjustmentId, expectedVersion, { id: user.id, name: user.name || user.email }, text.data);
  switch (result.status) {
    case "sent": {
      const noPublisher = !(await storeHasPublisher(activeStoreId));
      return { status: "sent", id: result.id, version: result.version, at: result.at.toISOString(), noPublisher, ...(noPublisher ? { message: NO_PUBLISHER_TEXT } : {}) };
    }
    case "draft-changed":
      return { status: "refused", message: DRAFT_CHANGED_TEXT };
    case "already-waiting":
      return { status: "already-waiting", message: "Already waiting for review", round: result.round };
  }
}

function decided(result: DecideOutcome): DecideReply {
  switch (result.status) {
    case "saved":
      return { status: "saved" };
    case "already-decided":
      return { status: "refused", message: alreadyDecidedText(result.state, result.by) };
    case "not-found":
      return { status: "refused", message: GONE };
  }
}

export async function requestChangesAction(reviewId: string, expectedVersion: number, note: string): Promise<DecideReply> {
  const check = await requireSwitchForAction("planograms.publish");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_PUBLISH };
  const { activeStoreId, user } = check.member;
  const text = noteInput.safeParse(note ?? "");
  if (!text.success) return { status: "refused", message: `Keep the note under ${NOTE_MAX} characters.` };
  if (!text.data.trim()) return { status: "refused", message: "Say what to change." };
  if (!isId(reviewId) || !versionInput.safeParse(expectedVersion).success) return { status: "refused", message: RELOAD };
  return decided(await requestChanges(activeStoreId, reviewId, expectedVersion, { id: user.id, name: user.name || user.email }, text.data));
}

export async function withdrawReviewAction(reviewId: string, expectedVersion: number): Promise<DecideReply> {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_WITHDRAW };
  const { activeStoreId, user } = check.member;
  if (!isId(reviewId) || !versionInput.safeParse(expectedVersion).success) return { status: "refused", message: RELOAD };
  if (!can(check.member, "planograms.publish")) {
    // A drafter withdraws only their own round: the sender is read from the round, never taken from the request.
    const round = can(check.member, "planograms.draft") ? await reviewById(activeStoreId, reviewId) : null;
    if (!round || round.sentBy !== user.id) return { status: "forbidden", message: NOT_ALLOWED_WITHDRAW };
  }
  return decided(await withdrawReview(activeStoreId, reviewId, expectedVersion, { id: user.id, name: user.name || user.email }));
}

/** The rounds of one draft's layer (adjustmentId null = the planogram's own), newest first. */
export async function reviewHistoryAction(fixtureId: string, adjustmentId: string | null): Promise<Round[]> {
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return [];
  const { activeStoreId } = check.member;
  if (!isId(fixtureId) || (adjustmentId !== null && !isId(adjustmentId))) return [];
  const planogram = (await loadPlanogram(activeStoreId, fixtureId)).row;
  return planogram ? reviewHistory(activeStoreId, planogram.id, adjustmentId) : [];
}

/** What the send dialog shows a drafter: the changes the draft would publish (the publish preview, read for those who may draft). */
export async function previewDraftAction(fixtureId: string): Promise<Preview | null> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return null;
  return isId(fixtureId) ? previewPublish(check.member.activeStoreId, fixtureId) : null;
}
