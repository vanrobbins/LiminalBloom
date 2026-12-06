"use server";

// Auto-Build actions (0.8.8 spec §4.3, §4.5). Input is parsed here; the store and person come from the session, never from input.
// Replies carry words the screen can show as-is, and never the model's text, the prompt or the ref tables.

import { z } from "zod";

import { can } from "@/lib/access/can";
import { aiStatusFor } from "@/lib/ai/status";
import type { AiFailure } from "@/lib/ai/types";
import { requireSwitchForAction } from "@/lib/current-member";
import { autoBuildInput } from "@/lib/planograms/auto-build/input";
import { buildProposal, RELOAD } from "@/lib/planograms/auto-build/build";
import type { LeftOut, Proposal } from "@/lib/planograms/auto-build/types";
import { inReviewReply, type InReviewReply } from "@/lib/planograms/review-words";

/** `usedToday` is the person's count after the request, so the line under Build stays right without a reload. */
export type BuildReply =
  | { status: "proposal"; proposal: Proposal; usedToday: number }
  | { status: "empty"; message: string; leftOut: LeftOut[]; usedToday: number }
  | { status: "failed"; reason: AiFailure; message: string; usedToday: number }
  | { status: "refused"; message: string }
  | { status: "forbidden"; message: string }
  | InReviewReply;

const NOT_ALLOWED_AUTO_BUILD = "Your role can't change planogram drafts.";
const REVIEW_LOCK = "This draft is waiting for review. Withdraw it to change it.";

export async function autoBuildAction(fixtureId: string, raw: unknown): Promise<BuildReply> {
  const check = await requireSwitchForAction("planograms.draft");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED_AUTO_BUILD };
  const { member } = check;
  const input = autoBuildInput.safeParse(raw);
  if (!z.uuid().safeParse(fixtureId).success || !input.success) return { status: "refused", message: describe(raw) };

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
