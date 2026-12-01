// The live review signal (0.7.5 spec 4.2): a person who sent a draft for review, or closed a round (sent back, withdrew, published),
// tells the room through awareness so peers reload at once. It is an event, not state: the server-rendered page is the lasting truth,
// and awareness (which read-only connections may set) disappears with the tab. Pure, no network. `at` is the round's creation time (ms),
// so a peer can tell a newer round from an old one still lingering in someone's awareness.

import { z } from "zod";

import type { Peer } from "@/lib/realtime/types";

const signalSchema = z.object({
  id: z.string().min(1).max(64),
  state: z.enum(["waiting", "changes_requested", "withdrawn", "published"]),
  at: z.number().finite(),
});
export type ReviewSignal = z.infer<typeof signalSchema>;

/** The newest round the server rendered into a page, any state (a round can also have ended). */
export type LatestRound = { id: string; state: string; at: number };

/** What one peer's awareness says about a round, or null (nothing, or it fails the check: it is the peer's own unchecked word). */
export function readSignal(state: unknown): ReviewSignal | null {
  const parsed = signalSchema.safeParse(state && typeof state === "object" ? (state as { review?: unknown }).review : undefined);
  return parsed.success ? parsed.data : null;
}

/** Every valid signal in the room. */
export const signalsOf = (peers: readonly Peer[]): ReviewSignal[] => peers.flatMap((p) => readSignal(p.state) ?? []);

/** Whether a round moving from `known` to `event` is forward: only waiting goes on to a closed state. */
const progressed = (event: string, known: string) => event !== known && event !== "waiting" && known === "waiting";

/**
 * Whether an event means this page is out of date. `latest` is the newest round the server put on the page (null: none).
 * Same round, same state: nothing new. Same round: news only if it progressed (waiting, then a closed state); a waiting event for a round the page
 * already knows closed is a stale one still in awareness. Another round: reload only if it is newer than the page's.
 * It only ever causes a reload; the server stays the referee.
 */
export function outOfDate(event: ReviewSignal, latest: LatestRound | null): boolean {
  if (!latest) return true;
  if (event.id === latest.id) return progressed(event.state, latest.state);
  return event.at > latest.at;
}
