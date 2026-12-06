// Who may open a socket (spec realtime-cloudflare 2.1): an allowed Origin, a good token, and the
// token's room equal to the room in the URL. Every refusal is the same bare 403.

import { type Claims, publicKey, verifyToken } from "./token";

/** REALTIME_PUBLIC_KEY_PREVIOUS is set only while the signing pair is being swapped (spec 0.7.8 6.2): a token verifies under either key. */
export type GuardEnv = { REALTIME_PUBLIC_KEY: string; REALTIME_PUBLIC_KEY_PREVIOUS?: string; ALLOWED_ORIGINS: string };

export const refuse = () => new Response(null, { status: 403 });

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** The claims of a token we signed, well-formed and unexpired, for the room named; null for anything else. */
async function claimsFor(token: string | null, room: string, env: GuardEnv, now: number): Promise<Claims | null> {
  if (!token || !env.REALTIME_PUBLIC_KEY) return null;
  // A key that will not import (misconfigured env) is skipped, so a bad key refuses its tokens rather than throwing a 500.
  for (const text of [env.REALTIME_PUBLIC_KEY, env.REALTIME_PUBLIC_KEY_PREVIOUS]) {
    const key = text ? await publicKey(text).catch(() => null) : null;
    const claims = key ? await verifyToken(token, key, now) : null;
    if (claims) return claims.room === room ? claims : null;
  }
  return null;
}

/**
 * The claims for this socket, or null. `room` is the name exactly as the URL carries it (partyserver
 * does not decode it), and our room ids never need encoding, so an encoded variant simply mismatches.
 * A purge token (0.8.10) is never a socket's: it deletes a room, it cannot join one.
 */
export async function checkToken(request: Request, room: string, env: GuardEnv, now = nowSeconds()): Promise<Claims | null> {
  const claims = await claimsFor(new URL(request.url).searchParams.get("token"), room, env, now);
  return claims && claims.access !== "purge" ? claims : null;
}

/** One allowlist entry as a whole-string match. A `*` stands for one or more of [a-z0-9-] (never a dot or slash), for Vercel Preview hosts. */
function originPattern(entry: string): RegExp {
  const escaped = entry.replace(/[.+?^${}()|[\]\\/]/g, "\\$&").replace(/\*/g, "[a-z0-9-]+");
  return new RegExp(`^${escaped}$`);
}

/** True when the request's Origin matches one of ALLOWED_ORIGINS (comma-separated; exact, or with `*` as above). */
export function originAllowed(request: Request, env: GuardEnv): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  return env.ALLOWED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean).some((entry) => (entry.includes("*") ? originPattern(entry).test(origin) : entry === origin));
}

/**
 * Carries the checked claims from the Worker to the room. A Durable Object is reachable only through
 * this Worker, and checkConnect always replaces the header, so a client can never supply its own.
 * The room then knows who a socket is at once, before any of its messages (no async check in the DO).
 */
export const CLAIMS_HEADER = "x-lb-claims";

/** The Worker-side check before a socket reaches its room: a 403, or the request carrying its claims. */
export async function checkConnect(request: Request, room: string, env: GuardEnv): Promise<Response | Request> {
  if (!originAllowed(request, env)) return refuse();
  const claims = await checkToken(request, room, env);
  if (!claims) return refuse();
  const forwarded = new Request(request);
  forwarded.headers.set(CLAIMS_HEADER, JSON.stringify(claims));
  return forwarded;
}

/**
 * The Worker-side check for a room purge (0.8.10): a POST with `Authorization: Bearer <token>` whose claims are `access: "purge"` for
 * exactly this room. A read or write token, a missing or expired one, or another room's, is a 403. No Origin check: only our server calls.
 */
export async function checkPurge(request: Request, room: string, env: GuardEnv, now = nowSeconds()): Promise<Response | Request> {
  const match = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "");
  const claims = await claimsFor(match?.[1] ?? null, room, env, now);
  if (!claims || claims.access !== "purge") return refuse();
  const forwarded = new Request(request);
  forwarded.headers.set(CLAIMS_HEADER, JSON.stringify(claims));
  return forwarded;
}

/** True for a POST carrying a good purge token (any room: the room itself is checked after routing). Cheap enough to run before the limiter; a bad token is just limited like any request. */
export async function hasPurgeToken(request: Request, env: GuardEnv, now = nowSeconds()): Promise<boolean> {
  if (request.method !== "POST") return false;
  const match = /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "");
  const room = /\/parties\/room\/([^/?]+)$/.exec(new URL(request.url).pathname)?.[1];
  if (!match || !room) return false;
  return (await claimsFor(match[1], room, env, now))?.access === "purge";
}

/** The claims checkConnect attached, or null (the room then closes the socket). */
export function forwardedClaims(request: Request): Claims | null {
  try {
    const claims = JSON.parse(request.headers.get(CLAIMS_HEADER) ?? "null") as Claims | null;
    return claims && typeof claims.sub === "string" && typeof claims.exp === "number" ? claims : null;
  } catch {
    return null;
  }
}
