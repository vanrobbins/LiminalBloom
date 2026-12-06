"use server";

// The Store page's AI connection (0.8.7 spec §4.1). Every action checks `ai.connect` and works on the session's active store only
// (CODESTYLE rule 8). The key arrives in `testAiKeyAction` and `saveAiConnectionAction` and goes nowhere but the adapter and
// `encryptForStore`; no reply carries it, only the last four characters through the page's read and model lists.

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { storeActorName } from "@/lib/access/actor-name";
import { loadAdapter } from "@/lib/ai/adapters";
import { type AiActor, changeModel, readConnection, removeConnection, saveConnection, setDailyCap } from "@/lib/ai/connection";
import { aiEnabled } from "@/lib/ai/enabled";
import { aiFetch } from "@/lib/ai/fake-fetch";
import { readStoredKey } from "@/lib/ai/key";
import { failureText } from "@/lib/ai/messages";
import { pickDefaultModel } from "@/lib/ai/models";
import { claimAiTest } from "@/lib/ai/test-limit";
import type { AiModel, AiProvider } from "@/lib/ai/types";
import { requireSwitchForAction } from "@/lib/current-member";

export type AiTestReply = { status: "ok"; models: AiModel[]; model: string | null } | { status: "refused"; message: string };
export type AiSaveReply = { status: "saved"; message: string } | { status: "refused"; message: string };

const NOT_ALLOWED = "Your role can't connect AI.";
const STALE = "Someone else just changed it. The page has the latest.";
const RELOAD = "Reload the page and try again.";
const WHOLE_KEY = "Paste the whole key.";
const TOO_MANY = "Too many tests. Wait a few minutes.";

const provider = z.enum(["anthropic"]);
const keyShape = z.string().trim().min(20).max(300).regex(/^\S+$/);
const model = z.string().min(1).max(100);
const version = z.int().min(0);

type Check = Awaited<ReturnType<typeof requireSwitchForAction>>;

function actorOf(check: Extract<Check, { status: "ok" }>): AiActor {
  const { member } = check;
  return { storeId: member.activeStoreId, userId: member.user.id, name: storeActorName(member) };
}

/** The models this key may use, or a refusal in words. Used by test and by save (which re-lists on the server). */
async function listFor(p: AiProvider, key: string) {
  const adapter = await loadAdapter(p);
  const listed = await adapter.listModels(key, { fetch: aiFetch() });
  return listed.ok ? { ok: true as const, models: listed.models } : { ok: false as const, message: failureText(listed.reason, p) };
}

export async function testAiKeyAction(providerIn: unknown, keyIn: unknown): Promise<AiTestReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  if (!aiEnabled()) return { status: "refused", message: failureText("off") };
  const p = provider.safeParse(providerIn);
  const key = keyShape.safeParse(keyIn);
  if (!p.success || !key.success) return { status: "refused", message: WHOLE_KEY };
  if (!(await claimAiTest(actor.userId))) return { status: "refused", message: TOO_MANY };
  const listed = await listFor(p.data, key.data);
  if (!listed.ok) return { status: "refused", message: listed.message };
  return { status: "ok", models: listed.models, model: pickDefaultModel(listed.models) };
}

export async function saveAiConnectionAction(input: unknown): Promise<AiSaveReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  if (!aiEnabled()) return { status: "refused", message: failureText("off") };
  const parsed = z.object({ provider, key: keyShape, model, expectedVersion: version }).safeParse(input);
  if (!parsed.success) return { status: "refused", message: z.object({ key: keyShape }).safeParse(input).success ? RELOAD : WHOLE_KEY };
  const { key, expectedVersion } = parsed.data;
  // Re-test on the server: a hand-made request can't skip the test, and the model must be one this key is offered. It counts against
  // the same 10-per-10-minutes limit as Test, so Save is not a free key checker (a normal connect costs two).
  if (!(await claimAiTest(actor.userId))) return { status: "refused", message: TOO_MANY };
  const listed = await listFor(parsed.data.provider, key);
  if (!listed.ok) return { status: "refused", message: listed.message };
  if (!listed.models.some((m) => m.id === parsed.data.model)) return { status: "refused", message: failureText("model_unavailable") };
  const written = await saveConnection(actor, { provider: parsed.data.provider, key, model: parsed.data.model, expectedVersion });
  if (!written.ok) return { status: "refused", message: STALE };
  revalidatePath("/store");
  return { status: "saved", message: "AI connected" };
}

/** The models the stored key may use, for the model picker; the key itself stays here. */
export async function listAiModelsAction(): Promise<AiTestReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  if (!aiEnabled()) return { status: "refused", message: failureText("off") };
  const stored = await readStoredKey(actor.storeId);
  if (!stored.ok) return { status: "refused", message: stored.reason === "none" ? failureText("not_connected") : "Replace the key and try again." };
  // Every listing is an outbound call with the store's own key, so it counts against the same 10 per 10 minutes as Test and Save.
  if (!(await claimAiTest(actor.userId))) return { status: "refused", message: TOO_MANY };
  const listed = await listFor(stored.provider, stored.key);
  if (!listed.ok) return { status: "refused", message: listed.message };
  return { status: "ok", models: listed.models, model: stored.model };
}

export async function changeAiModelAction(modelIn: unknown, expectedVersion: unknown): Promise<AiSaveReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  if (!aiEnabled()) return { status: "refused", message: failureText("off") };
  const m = model.safeParse(modelIn);
  const v = version.safeParse(expectedVersion);
  if (!m.success || !v.success) return { status: "refused", message: RELOAD };
  const stored = await readStoredKey(actor.storeId);
  if (!stored.ok) return { status: "refused", message: stored.reason === "none" ? failureText("not_connected") : "Replace the key and try again." };
  if (!(await claimAiTest(actor.userId))) return { status: "refused", message: TOO_MANY };
  const listed = await listFor(stored.provider, stored.key);
  if (!listed.ok) return { status: "refused", message: listed.message };
  if (!listed.models.some((x) => x.id === m.data)) return { status: "refused", message: failureText("model_unavailable") };
  const written = await changeModel(actor, m.data, stored.model, v.data);
  if (!written.ok) return { status: "refused", message: written.reason === "stale" ? STALE : failureText("not_connected") };
  revalidatePath("/store");
  return { status: "saved", message: "Model changed" };
}

export async function setAiDailyCapAction(capIn: unknown, expectedVersion: unknown): Promise<AiSaveReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  const cap = z.int().min(1).max(500).nullable().safeParse(capIn);
  const v = version.safeParse(expectedVersion);
  if (!cap.success) return { status: "refused", message: "Use a number from 1 to 500, or leave it blank." };
  if (!v.success) return { status: "refused", message: RELOAD };
  const from = (await readConnection(actor.storeId))?.dailyCap ?? null;
  const written = await setDailyCap(actor, cap.data, from, v.data);
  if (!written.ok) return { status: "refused", message: written.reason === "stale" ? STALE : failureText("not_connected") };
  revalidatePath("/store");
  return { status: "saved", message: "Saved" };
}

export async function removeAiConnectionAction(expectedVersion: unknown): Promise<AiSaveReply> {
  const check = await requireSwitchForAction("ai.connect");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const actor = actorOf(check);
  const v = version.safeParse(expectedVersion);
  if (!v.success) return { status: "refused", message: RELOAD };
  const removed = await removeConnection(actor, v.data);
  if (!removed.ok) return { status: "refused", message: removed.reason === "stale" ? STALE : failureText("not_connected") };
  revalidatePath("/store");
  return { status: "saved", message: "AI connection removed" };
}

