// The shapes shared by every AI adapter and by `callAi` (0.8.7 spec §5, §6). Pure and client-safe: no server imports.

export type AiProvider = "anthropic";

export type AiMessage = { role: "user" | "assistant"; content: string };
/** `maxTokens` is 1..8192; `purpose` names the feature in the log (`auto_build`). */
export type AiRequest = { purpose: string; system?: string; messages: AiMessage[]; maxTokens: number };

/** Why a request did not produce text. `off`, `not_connected` and `key_unreadable` never reach a provider; the rest are the log's outcomes (`out_of_credit` is logged as `provider_error`). */
export type AiFailure = "off" | "not_connected" | "capped" | "key_rejected" | "rate_limited" | "model_unavailable" | "provider_error" | "timeout" | "bad_response" | "out_of_credit" | "key_unreadable";

export type AiResult =
  | { ok: true; text: string; truncated: boolean; tokensIn: number; tokensOut: number; requestId: string }
  | { ok: false; reason: AiFailure; message: string; requestId: string | null };

/** A model a key may use: the provider's id and its display name. */
export type AiModel = { id: string; name: string };

/** What an adapter returns: never a throw for a provider problem, and never the provider's own error text. */
export type ModelsResult = { ok: true; models: AiModel[] } | { ok: false; reason: AiFailure };
export type SendResult =
  | { ok: true; text: string; truncated: boolean; tokensIn: number; tokensOut: number }
  | { ok: false; reason: AiFailure; tokensIn: number; tokensOut: number };

export type SendInput = { key: string; model: string; request: AiRequest; fetch?: typeof fetch; signal?: AbortSignal };

/** One provider. A second one is an enum value, one file and one registry line. */
export type AiAdapter = {
  provider: AiProvider;
  /** Model ids in the order the picker lists them first; the provider's other models follow. */
  knownModels: readonly string[];
  listModels(key: string, deps?: { fetch?: typeof fetch }): Promise<ModelsResult>;
  send(input: SendInput): Promise<SendResult>;
};
