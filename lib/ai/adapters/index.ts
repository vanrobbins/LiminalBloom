// The adapter registry (0.8.7 spec §6). Dynamic imports: an adapter's code loads only when a store with that provider is used.

import type { AiAdapter, AiProvider } from "../types";

const LOADERS: Record<AiProvider, () => Promise<AiAdapter>> = {
  anthropic: async () => (await import("./anthropic")).anthropicAdapter,
};

export function loadAdapter(provider: AiProvider): Promise<AiAdapter> {
  return LOADERS[provider]();
}
