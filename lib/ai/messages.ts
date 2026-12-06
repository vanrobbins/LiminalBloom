// The plain words for each way a request can fail (0.8.7 spec §2). Pure and client-safe. Never the provider's own text.

import type { AiFailure } from "./types";

export const PROVIDER_NAME = { anthropic: "Anthropic" } as const;

/** `canConnect`: the reader holds `ai.connect`, so a fix on the Store page is theirs to make; otherwise they are pointed at the Store Manager. */
export function failureText(reason: AiFailure, provider: keyof typeof PROVIDER_NAME = "anthropic", canConnect = false): string {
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
    case "out_of_credit":
      return `${name} says this account is out of credit. Add credit in ${name}'s console.`;
    case "key_unreadable":
      return canConnect ? "Reconnect AI on the Store page." : "Ask your Store Manager to reconnect AI.";
    case "timeout":
    case "provider_error":
      return `Couldn't reach ${name}. Try again.`;
    case "bad_response":
      return `${name} sent something unexpected. Try again.`;
  }
}
