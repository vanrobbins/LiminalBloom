"use server";

// Auto-Build actions (0.8.8 spec §4.3, §4.5). Input is parsed here; the store and person come from the session, never from input.
// Replies carry words the screen can show as-is, and never the model's text, the prompt or the ref tables.

import { autoBuildRule } from "@liminal-bloom/services/limits";
import { z } from "zod";

import { can } from "@/lib/access/can";
import { aiStatusFor } from "@/lib/ai/status";
import type { AiFailure } from "@/lib/ai/types";
import { limiter, services } from "@/lib/auth";
import { requireSwitchForAction } from "@/lib/current-member";
import { acceptInput, autoBuildInput, undoInput, type UndoInput } from "@/lib/planograms/auto-build/input";
import { buildProposal, RELOAD } from "@/lib/planograms/auto-build/build";
import type { LeftOut, Proposal } from "@/lib/planograms/auto-build/types";
import { draftState } from "@/lib/planograms/queries";
import { inReviewReply, type InReviewReply } from "@/lib/planograms/review-words";
import type { DraftState } from "@/lib/planograms/types";
import { applyAutoBuild, undoAutoBuild } from "@/lib/planograms/write-auto-build";

/** `usedToday` is the person's count after the request, so the line under Build stays right without a reload. */
export type BuildReply =
  | { status: "proposal"; proposal: Proposal; usedToday: number }
  | { status: "empty"; message: string; leftOut: LeftOut[]; usedToday: number }
  | { status: "failed"; reason: AiFailure; message: string; usedToday: number }
  | { status: "refused"; message: string }
  | { status: "forbidden"; message: string }
  | InReviewReply;

const NOT_ALLOWED_AUTO_BUILD = "Your role can't change planogram drafts.";
const CHANGED = "Changed on another device";
const FACES_CHANGED = "These faces changed while you looked. Build again or Discard.";
const UNDO_REFUSED = "The draft changed since. Remove the tiles by hand.";
const TOO_MANY_BUILDS = "Too many builds in a minute. Try again shortly.";
const REVIEW_LOCK = "This draft is waiting for review. Withdraw it to change it.";

/** `started`: this Accept began the draft (the screen's first-change bookkeeping). `undo` is the one-shot token the toast's Undo sends back. */
export type AcceptReply =
  | { status: "saved"; draft: DraftState; started: boolean; placed: number; leftOut: LeftOut[]; undo: UndoInput }
  | { status: "faces-changed"; message: string }
  | { status: "refused"; message: string; draft: DraftState | null }
  | { status: "forbidden"; message: string; draft: null }
  | (InReviewReply & { draft: DraftState | null });
export type UndoReply =
  | { status: "saved"; draft: DraftState }
  | { status: "refused"; message: string; draft: DraftState | null }
  | { status: "forbidden"; message: string; draft: null }
  | (InReviewReply & { draft: DraftState | null });

export async function autoBuildAction(fixtureId: string, raw: unknown): Promise<BuildReply> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_AUTO_BUILD };
  const { member } = check;
  const input = autoBuildInput.safeParse(raw);
  if (!z.uuid().safeParse(fixtureId).success || !input.success) return { status: "refused", message: describe(raw) };

  // Six a minute per person, counted before anything is read or sent (fail-open: a broken limiter lets the request through).
  if (!(await limiter.limit(`auto-build:${member.user.id}`, autoBuildRule(services.mail))).ok) return { status: "refused", message: TOO_MANY_BUILDS };

  const person = { userId: member.user.id, name: member.user.name || member.user.email, canConnect: can(member, "ai.connect") };
  const result = await buildProposal(member.activeStoreId, person, fixtureId, input.data);
  switch (result.status) {
    case "refused":
      return result;
    case "in-review":
      return inReviewReply(result, REVIEW_LOCK);
    default: {
      // A request was made: read the person's count again for the line under Build.
      const { usedToday } = await aiStatusFor(member);
      return { ...result, usedToday };
    }
  }
}

/** The words for input the form should never have sent (the sheet stops these first): the first rule that fails. */
function describe(raw: unknown): string {
  const body = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  if (Array.isArray(body.productIds) && body.productIds.length > 40) return "Pick up to 40 products.";
  if (Array.isArray(body.productIds) && body.productIds.length === 0) return "Pick at least one product.";
  if (typeof body.guidance === "string" && body.guidance.trim().length > 300) return "Keep the guidance under 300 characters.";
  return RELOAD;
}

export async function acceptAutoBuildAction(fixtureId: string, raw: unknown): Promise<AcceptReply> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_AUTO_BUILD, draft: null };
  const { activeStoreId } = check.member;
  const input = acceptInput.safeParse(raw);
  if (!z.uuid().safeParse(fixtureId).success || !input.success) return { status: "refused", message: RELOAD, draft: null };
  const result = await applyAutoBuild(activeStoreId, fixtureId, input.data);
  if (result.status === "faces-changed") return { status: "faces-changed", message: FACES_CHANGED };
  const draft = await draftState(activeStoreId, fixtureId);
  switch (result.status) {
    case "saved":
      return draft ? { status: "saved", draft, started: result.started, placed: result.placed, leftOut: result.leftOut, undo: result.undo } : { status: "refused", message: CHANGED, draft };
    case "in-review":
      return { ...inReviewReply(result, REVIEW_LOCK), draft };
    case "invalid":
      return { status: "refused", message: result.message, draft };
    default:
      return { status: "refused", message: result.status === "not-found" ? "This fixture is no longer on the map." : CHANGED, draft };
  }
}

export async function undoAutoBuildAction(fixtureId: string, raw: unknown): Promise<UndoReply> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_AUTO_BUILD, draft: null };
  const { activeStoreId } = check.member;
  const input = undoInput.safeParse(raw);
  if (!z.uuid().safeParse(fixtureId).success || !input.success) return { status: "refused", message: RELOAD, draft: null };
  const result = await undoAutoBuild(activeStoreId, fixtureId, input.data);
  const draft = await draftState(activeStoreId, fixtureId);
  switch (result.status) {
    case "saved":
      return draft ? { status: "saved", draft } : { status: "refused", message: CHANGED, draft };
    case "in-review":
      return { ...inReviewReply(result, REVIEW_LOCK), draft };
    case "invalid":
      return { status: "refused", message: result.message, draft };
    case "changed":
      return { status: "refused", message: UNDO_REFUSED, draft };
    default:
      return { status: "refused", message: "This fixture is no longer on the map.", draft };
  }
}
