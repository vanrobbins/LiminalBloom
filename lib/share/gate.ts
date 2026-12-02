// The share page's gate (0.7.6 spec 4.3 step 1): public links are reached only through the Worker, which adds
// `x-share-gate`. Production without the secret fails closed; elsewhere (dev, e2e, previews) no secret means open.

import { timingSafeEqual } from "node:crypto";

export type GateState = "open" | "refused" | "closed";

export function gateOpen(headers: { get(name: string): string | null }): GateState {
  const secret = process.env.SHARE_GATE_SECRET;
  if (!secret) return process.env.VERCEL_ENV === "production" ? "closed" : "open";
  const sent = Buffer.from(headers.get("x-share-gate") ?? "");
  const want = Buffer.from(secret);
  return sent.length === want.length && timingSafeEqual(sent, want) ? "open" : "refused";
}
