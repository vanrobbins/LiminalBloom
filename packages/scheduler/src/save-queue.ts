// The browser's side of saving (spec §5.2), the shape of lib/layout/save-queue.ts without rebase: one request in
// flight at a time, edits made meanwhile go together in the next save, and a conflict throws local edits away.

import { countChanges, diff, isEmpty, type DayChanges } from "./diff";
import type { Day } from "./model";

export const SAVE_DELAY_MS = 600;
const MAX_RETRY_MS = 30_000;

/** `sent` is the day as it was when the request went out; it becomes `confirmed` when the save lands. */
export type Queue = { confirmed: Day; inFlight: DayChanges | null; sent: Day | null; attempt: number };

export function createQueue(confirmed: Day): Queue {
  return { confirmed, inFlight: null, sent: null, attempt: 0 };
}

export function hasPending(queue: Queue, present: Day): boolean {
  return queue.inFlight !== null || !isEmpty(diff(queue.confirmed, present));
}

export function begin(queue: Queue, present: Day): { queue: Queue; request: DayChanges } | null {
  if (queue.inFlight) return null;
  const request = diff(queue.confirmed, present);
  if (isEmpty(request)) return null;
  return { queue: { ...queue, inFlight: request, sent: present }, request };
}

/** The server took it: what was sent is now the confirmed day, at the version the server returned. */
export function succeeded(queue: Queue, version: number): Queue {
  if (!queue.sent) return queue;
  return { confirmed: { ...queue.sent, version }, inFlight: null, sent: null, attempt: 0 };
}

/** A save that never reached the server: try again later, waiting longer each time. */
export function failed(queue: Queue): { queue: Queue; retryInMs: number } {
  const attempt = queue.attempt + 1;
  return { queue: { ...queue, inFlight: null, sent: null, attempt }, retryInMs: Math.min(1000 * 2 ** (attempt - 1), MAX_RETRY_MS) };
}

/** Someone else saved first: take the server's day and count what this editor loses. */
export function conflicted(queue: Queue, present: Day, server: Day): { queue: Queue; dropped: number } {
  return { queue: createQueue(server), dropped: countChanges(diff(queue.confirmed, present)) };
}

/** The server said no and will keep saying it: `words` is its reason; the editor goes back to the last saved day. */
export function refusedNotice(words: string, dropped: number): string {
  if (dropped <= 0) return `${words} The day has been reloaded.`;
  const lost = dropped === 1 ? "change wasn't" : `${dropped} changes weren't`;
  return `${words} The day has been reloaded; your last ${lost} saved.`;
}

export function conflictNotice(dropped: number): string {
  if (dropped <= 0) return "Someone else changed this day. It has been reloaded.";
  const lost = dropped === 1 ? "change wasn't" : `${dropped} changes weren't`;
  return `Someone else changed this day. It has been reloaded; your last ${lost} saved.`;
}
