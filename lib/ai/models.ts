// Ordering the model picker (0.8.7 spec §4.1 item 3). Pure and client-safe.

import type { AiModel } from "./types";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

const rank = (id: string, known: readonly string[]) => {
  const at = known.findIndex((k) => id === k || id.startsWith(`${k}-`));
  return at === -1 ? known.length : at;
};

/** The adapter's known models first, in its order; the rest keep the provider's order. */
export function orderModels(models: readonly AiModel[], known: readonly string[]): AiModel[] {
  return models.map((m, i) => ({ m, i })).sort((a, b) => rank(a.m.id, known) - rank(b.m.id, known) || a.i - b.i).map(({ m }) => m);
}

/** Sonnet 5.5 when the key offers it, else the first listed. */
export function pickDefaultModel(ordered: readonly AiModel[]): string | null {
  return (ordered.find((m) => m.id === DEFAULT_MODEL || m.id.startsWith(`${DEFAULT_MODEL}-`)) ?? ordered[0])?.id ?? null;
}
