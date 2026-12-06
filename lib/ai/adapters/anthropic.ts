// The Anthropic adapter over `fetch`, no package (0.8.7 spec §6). The base URL is a constant: nothing from input chooses where a
// request goes. The key goes only in the `x-api-key` header. A provider's own error text is never returned or logged: errors map to a
// reason and nothing else, and a thrown error's message (which could carry anything) is dropped.

import "server-only";

import { z } from "zod";

import { orderModels } from "../models";
import type { AiAdapter, AiFailure, ModelsResult, SendInput, SendResult } from "../types";

export const ANTHROPIC_BASE = "https://api.anthropic.com";
const VERSION = "2023-06-01";
const LIST_TIMEOUT_MS = 15_000;

const KNOWN = ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-fable-5-2"] as const;

const modelsBody = z.object({ data: z.array(z.object({ id: z.string().min(1), display_name: z.string().optional() })) });
const messageBody = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  stop_reason: z.string().nullable().optional(),
  usage: z.object({ input_tokens: z.number().int().min(0), output_tokens: z.number().int().min(0) }),
});

const headers = (key: string) => ({ "x-api-key": key, "anthropic-version": VERSION, "content-type": "application/json" });

/** A failed status as a reason. A 400 is read from its body: billing is `out_of_credit`; a missing model is `not_found_error` or a message that starts `model:`. */
async function reasonFor(res: Response): Promise<AiFailure> {
  if (res.status === 401 || res.status === 403) return "key_rejected";
  if (res.status === 404) return "model_unavailable";
  if (res.status === 429) return "rate_limited";
  if (res.status === 400) {
    try {
      const { error } = (await res.json()) as { error?: { type?: unknown; message?: unknown } };
      const message = typeof error?.message === "string" ? error.message : "";
      if (/credit|billing/i.test(message)) return "out_of_credit";
      return error?.type === "not_found_error" || /^model:/i.test(message) ? "model_unavailable" : "provider_error";
    } catch {
      return "provider_error";
    }
  }
  return "provider_error";
}

/** An abort or timeout is `timeout`; any other thrown error (network, a bad header) is `provider_error`. The message is dropped. */
const thrownReason = (error: unknown): AiFailure => (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError") ? "timeout" : "provider_error");

async function listModels(key: string, deps: { fetch?: typeof fetch } = {}): Promise<ModelsResult> {
  const doFetch = deps.fetch ?? globalThis.fetch;
  try {
    const res = await doFetch(`${ANTHROPIC_BASE}/v1/models?limit=100`, { method: "GET", headers: headers(key), signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
    if (!res.ok) return { ok: false, reason: await reasonFor(res) };
    const parsed = modelsBody.safeParse(await res.json());
    if (!parsed.success) return { ok: false, reason: "bad_response" };
    const models = parsed.data.data.map((m) => ({ id: m.id, name: m.display_name || m.id }));
    return { ok: true, models: orderModels(models, KNOWN) };
  } catch (error) {
    // A body that is not JSON throws from res.json(): the key was fine and the answer was junk.
    return { ok: false, reason: error instanceof SyntaxError ? "bad_response" : thrownReason(error) };
  }
}

async function send({ key, model, request, fetch: doFetchIn, signal }: SendInput): Promise<SendResult> {
  const doFetch = doFetchIn ?? globalThis.fetch;
  const fail = (reason: AiFailure): SendResult => ({ ok: false, reason, tokensIn: 0, tokensOut: 0 });
  try {
    const body = { model, max_tokens: request.maxTokens, messages: request.messages, ...(request.system ? { system: request.system } : {}) };
    const res = await doFetch(`${ANTHROPIC_BASE}/v1/messages`, { method: "POST", headers: headers(key), body: JSON.stringify(body), signal });
    if (!res.ok) return fail(await reasonFor(res));
    const parsed = messageBody.safeParse(await res.json());
    if (!parsed.success) return fail("bad_response");
    const { content, stop_reason, usage } = parsed.data;
    const blocks = content.filter((c) => c.type === "text" && typeof c.text === "string");
    const tokens = { tokensIn: usage.input_tokens, tokensOut: usage.output_tokens };
    if (blocks.length === 0) return { ok: false, reason: "bad_response", ...tokens };
    return { ok: true, text: blocks.map((c) => c.text).join(""), truncated: stop_reason === "max_tokens", ...tokens };
  } catch (error) {
    return fail(error instanceof SyntaxError ? "bad_response" : thrownReason(error));
  }
}

export const anthropicAdapter: AiAdapter = { provider: "anthropic", knownModels: KNOWN, listModels, send };
