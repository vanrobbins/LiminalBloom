// The share page's gate (0.7.6 spec 4.3 step 1): public links are reached only through the Worker, which adds
// `x-share-gate`. Production without the secret fails closed; elsewhere (dev, e2e, previews) no secret means open.

import { timingSafeEqual } from "node:crypto";

export type GateState = "open" | "refused" | "closed";

export function gateOpen(headers: { get(name: string): string | null }): GateState {
  const secret = process.env.SHARE_GATE_SECRET;
  if (!secret) return process.env.VERCEL_ENV === "production" ? "closed" : "open";
  const sent = Buffer.from(headers.get("x-share-gate") ?? "");
  // SHARE_GATE_SECRET_PREVIOUS is set only while the secret is being swapped (0.7.8 spec 6.3): the Worker sends one, either opens.
  const wanted = [secret, process.env.SHARE_GATE_SECRET_PREVIOUS].filter((s): s is string => Boolean(s));
  // Every candidate is compared (no early exit on the first match) so timing does not say which one matched.
  const matches = wanted.map((s) => {
    const want = Buffer.from(s);
    return sent.length === want.length && timingSafeEqual(sent, want);
  });
  return matches.some(Boolean) ? "open" : "refused";
}
