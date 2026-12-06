// The plain words for each way a request can fail (0.8.7 spec §2). Pure and client-safe. Never the provider's own text.

import type { AiFailure } from "./types";

export const PROVIDER_NAME = { anthropic: "Anthropic" } as const;

export function failureText(reason: AiFailure, provider: keyof typeof PROVIDER_NAME = "anthropic"): string {
  const name = PROVIDER_NAME[provider];
  switch (reason) {
    case "off":
      return "AI is turned off for the app right now.";
    case "not_connected":
      return "AI isn't connected for this store yet.";
    case "capped":
      return "You've used today's AI requests. More tomorrow.";
    case "key_rejected":
      return `${name} didn't accept this key. Check it and try again.`;
    case "rate_limited":
      return `${name} is busy for this key. Try again in a minute.`;
    case "model_unavailable":
      return "That model isn't offered to this key any more. Pick another.";
    case "timeout":
    case "provider_error":
      return `Couldn't reach ${name}. Try again.`;
    case "bad_response":
      return `${name} sent something unexpected. Try again.`;
  }
}
