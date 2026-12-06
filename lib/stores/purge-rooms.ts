// Tells the realtime Worker to delete the rooms of a deleted store (0.8.10 spec §4.4): one signed POST per room (a 60 s purge token in
// the Authorization header). With no Worker host set (dev without the Worker) there is nothing to purge, so it counts as done. A 404
// from an old Worker, a timeout or any other answer is not done: the sweep retries the whole record after the Worker is deployed.

import "server-only";

import { issuePurgeToken } from "@/lib/realtime/server";

const TIMEOUT_MS = 5000;
const AT_ONCE = 5;
const RETRIES = 2;
const MAX_WAIT_MS = 3000;

type Fetcher = typeof fetch;

/** The Worker's origin from NEXT_PUBLIC_REALTIME_HOST (no scheme; plain http only for localhost, as the browser's provider does). */
function workerOrigin(): string | null {
  const host = (process.env.NEXT_PUBLIC_REALTIME_HOST ?? "").trim();
  if (!host) return null;
  return `${/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https"}://${host}`;
}

/** A 429 (the Worker's per-IP limiter, which a purge token skips once the Worker is current) waits its Retry-After, at most MAX_WAIT_MS, and goes again. */
async function purgeOne(origin: string, room: string, fetcher: Fetcher, wait: (ms: number) => Promise<void>): Promise<boolean> {
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    const token = await issuePurgeToken(room);
    if (!token) return false;
    try {
      const res = await fetcher(`${origin}/parties/room/${room}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 204) return true;
      if (res.status !== 429) return false;
      await wait(Math.min(MAX_WAIT_MS, Math.max(0, Number(res.headers.get("Retry-After") ?? 1) * 1000) || 1000));
    } catch {
      return false;
    }
  }
  return false;
}

/** True when every room is purged (or there is no Worker to ask). Never throws. */
export async function purgeRooms(rooms: readonly string[], fetcher: Fetcher = fetch, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<boolean> {
  const origin = workerOrigin();
  if (!origin || rooms.length === 0) return true;
  let all = true;
  for (let i = 0; i < rooms.length; i += AT_ONCE) {
    const results = await Promise.all(rooms.slice(i, i + AT_ONCE).map((room) => purgeOne(origin, room, fetcher, wait)));
    if (results.includes(false)) all = false;
  }
  return all;
}
