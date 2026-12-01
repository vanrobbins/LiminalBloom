// Signs a room token for our Cloudflare Worker (spec realtime-cloudflare 2.3). One of the two files
// (with client.ts) that know which realtime server we use. The private key stays on the server; the
// Worker holds only the public key, so it can check tokens but never make one. The token route
// decides who may have which access; this only signs it, for exactly one room.

import "server-only";

import { requiredEnv } from "@/lib/env";

/** Ten minutes: the client fetches a fresh token on every connect, and the Worker closes a socket whose token has run out. */
export const TOKEN_TTL_SECONDS = 600;

const encoder = new TextEncoder();
let key: Promise<CryptoKey> | null = null;

/** Imported on first use, so importing this file never needs the key (builds, tests). A failed import is not kept. */
function signingKey(): Promise<CryptoKey> {
  if (!key) {
    key = (async () => crypto.subtle.importKey("pkcs8", Buffer.from(requiredEnv("REALTIME_SIGNING_KEY"), "base64"), { name: "Ed25519" }, false, ["sign"]))();
    key.catch(() => (key = null));
  }
  return key;
}

const base64url = (bytes: Uint8Array | string) => Buffer.from(bytes).toString("base64url");

/**
 * A token that lets `person` into `roomId` and nothing else. "read" still lets them publish
 * awareness (who is here); only "write" lets them change the doc.
 */
export async function issueToken(person: { userId: string; name: string; initials: string }, roomId: string, access: "read" | "write", now = Math.floor(Date.now() / 1000)): Promise<{ status: number; body: string }> {
  const claims = { sub: person.userId, name: person.name, initials: person.initials, room: roomId, access, aud: "realtime", iat: now, exp: now + TOKEN_TTL_SECONDS };
  const unsigned = `${base64url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }))}.${base64url(JSON.stringify(claims))}`;
  try {
    const signature = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, await signingKey(), encoder.encode(unsigned)));
    return { status: 200, body: JSON.stringify({ token: `${unsigned}.${base64url(signature)}` }) };
  } catch (error) {
    // A missing or bad key: logged here (requiredEnv names the variable), a bare failure to the caller.
    console.error("realtime token signing failed", error);
    return { status: 500, body: "" };
  }
}
