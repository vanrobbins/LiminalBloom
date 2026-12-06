// `callAi`: the one door every AI feature goes through (0.8.7 spec §5). Server only. The caller passes the store and person from
// `requireSwitchForAction` (never from a request) and has checked its own switch. It returns, never throws, for provider and limit
// problems; it throws only on a bad request shape (a programming error). The key stays in this function and the adapter.

import "server-only";

import { z } from "zod";

import { storeTimezone } from "@/lib/store-settings";

import { loadAdapter } from "./adapters";
import { aiEnabled } from "./enabled";
import { aiFetch } from "./fake-fetch";
import { readStoredKey } from "./key";
import { finish, reserve } from "./log";
import { failureText } from "./messages";
import type { AiFailure, AiRequest, AiResult } from "./types";

const TIMEOUT_MS = 60_000;

const requestShape = z.object({
  purpose: z.string().regex(/^[a-z][a-z_]{1,30}$/),
  system: z.string().max(100_000).optional(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(200_000) })).min(1).max(100),
  maxTokens: z.number().int().min(1).max(8192),
}).refine((r) => r.messages[0].role === "user", { message: "the first message must be from the user" });

/** The log's outcome for a failure that reached the provider; out of credit has no outcome of its own (no migration) and logs as `provider_error`. */
const outcomeFor = (reason: AiFailure): Exclude<AiFailure, "off" | "not_connected" | "capped" | "out_of_credit" | "key_unreadable"> =>
  reason === "out_of_credit" || reason === "off" || reason === "not_connected" || reason === "capped" || reason === "key_unreadable" ? "provider_error" : reason;

const refuse = (reason: AiFailure, message: string, requestId: string | null = null): AiResult => ({ ok: false, reason, message, requestId });

export async function callAi(
  storeId: string,
  person: { userId: string; name: string; canConnect?: boolean },
  request: AiRequest,
  deps: { fetch?: typeof fetch; now?: Date } = {},
): Promise<AiResult> {
  requestShape.parse(request);
  if (!aiEnabled()) return refuse("off", failureText("off"));

  const stored = await readStoredKey(storeId);
  if (!stored.ok) return stored.reason === "none" ? refuse("not_connected", failureText("not_connected")) : refuse("key_unreadable", failureText("key_unreadable", "anthropic", person.canConnect === true));

  const now = deps.now ?? new Date();
  const slot = await reserve({ storeId, userId: person.userId, name: person.name, provider: stored.provider, model: stored.model, purpose: request.purpose, dailyCap: stored.dailyCap, zone: await storeTimezone(storeId), now });
  if (!slot.reserved) return refuse("capped", `You've used today's ${stored.dailyCap} AI requests. More tomorrow.`, slot.id);

  const adapter = await loadAdapter(stored.provider);
  let sent;
  try {
    sent = await adapter.send({ key: stored.key, model: stored.model, request, fetch: deps.fetch ?? aiFetch(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // An adapter should not throw; if it does, the row still closes and the error text (which could name the key) is dropped.
    sent = { ok: false as const, reason: "provider_error" as const, tokensIn: 0, tokensOut: 0 };
  }
  await finish(storeId, slot.id, { outcome: sent.ok ? "ok" : outcomeFor(sent.reason), tokensIn: sent.tokensIn, tokensOut: sent.tokensOut });
  if (!sent.ok) return refuse(sent.reason, failureText(sent.reason, stored.provider), slot.id);
  return { ok: true, text: sent.text, truncated: sent.truncated, tokensIn: sent.tokensIn, tokensOut: sent.tokensOut, requestId: slot.id };
}
