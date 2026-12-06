"use server";

// Store setup's skips (0.8.9 spec §4.3). Skipping hides a step from everyone who could do it, so each action takes that
// step's own switch, read from the database; "Skip the rest" skips what the viewer's own steps leave open, worked out here
// from fresh facts, never from a list the browser sends.

import { revalidatePath } from "next/cache";

import { storeActorName } from "@/lib/access/actor-name";
import type { Switch } from "@/lib/access/switches";
import { requireSwitchForAction } from "@/lib/current-member";
import { loadSetup } from "@/lib/setup/load";
import { deleteSkip, insertSkips } from "@/lib/setup/skips";
import { isStepKey, STEPS } from "@/lib/setup/words";

export type SkipReply = { status: "ok" } | { status: "refused"; message: string };
export type SkipRestReply = { status: "ok"; skipped: number } | { status: "refused"; message: string };

const NOT_ALLOWED = "Your role can't do that step.";
const BAD_STEP = "That step isn't on the list. Reload the page.";

// A plain lookup, not a call: the guard scan wants nothing run before the guard.
const SWITCH_OF: Record<string, Switch> = Object.fromEntries(STEPS.map((s) => [s.key, s.switch]));
const SKIP_SWITCH_OF: Record<string, Switch> = Object.fromEntries(STEPS.map((s) => [s.key, s.skipSwitch ?? s.switch]));

function refresh() {
  revalidatePath("/setup");
  revalidatePath("/home");
}

export async function skipSetupStep(step: unknown): Promise<SkipReply> {
  const check = await requireSwitchForAction(typeof step === "string" ? (SKIP_SWITCH_OF[step] ?? "view") : "view");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  if (!isStepKey(step)) return { status: "refused", message: BAD_STEP };
  const { member } = check;
  await insertSkips({ storeId: member.activeStoreId, userId: member.user.id, name: storeActorName(member) }, [step]);
  refresh();
  return { status: "ok" };
}

export async function unskipSetupStep(step: unknown): Promise<SkipReply> {
  const check = await requireSwitchForAction(typeof step === "string" ? (SWITCH_OF[step] ?? "view") : "view");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  if (!isStepKey(step)) return { status: "refused", message: BAD_STEP };
  await deleteSkip(check.member.activeStoreId, step);
  refresh();
  return { status: "ok" };
}

export async function skipRemainingSteps(): Promise<SkipRestReply> {
  // Every member holds `view`; which steps they may skip is decided below by the steps their own switches show.
  const check = await requireSwitchForAction("view");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const { member } = check;
  const left = (await loadSetup(member)).steps.filter((s) => !s.optional && s.canSkip && (s.state === "open" || s.state === "waiting")).map((s) => s.key);
  await insertSkips({ storeId: member.activeStoreId, userId: member.user.id, name: storeActorName(member) }, left);
  refresh();
  return { status: "ok", skipped: left.length };
}
