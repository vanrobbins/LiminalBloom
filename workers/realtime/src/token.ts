// Checks a room token (spec realtime-cloudflare 2.3): an Ed25519-signed JWT made by our Next route
// after its access check. The Worker holds only the public key, so it can check tokens, never make them.

import { fromBase64, fromBase64url } from "./base64url";

export type Claims = { sub: string; name: string; initials: string; room: string; access: "read" | "write" | "purge"; aud: "realtime"; iat: number; exp: number };

const decoder = new TextDecoder();
const keys = new Map<string, Promise<CryptoKey>>();

/** The imported public key, cached per isolate (importKey on every connect would be wasted work). A failed import is not cached. */
export function publicKey(spkiBase64: string): Promise<CryptoKey> {
  let key = keys.get(spkiBase64);
  if (!key) {
    key = (async () => crypto.subtle.importKey("spki", fromBase64(spkiBase64), { name: "Ed25519" }, false, ["verify"]))();
    key.catch(() => keys.delete(spkiBase64));
    keys.set(spkiBase64, key);
  }
  return key;
}

function json(part: string): unknown {
  const bytes = fromBase64url(part);
  if (!bytes) return null;
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch {
    return null;
  }
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** The claims when every field has its exact shape; null otherwise. Checked by hand (no zod in the Worker). */
function toClaims(v: unknown): Claims | null {
  if (typeof v !== "object" || v === null) return null;
  const c = v as Record<string, unknown>;
  if (!isText(c.sub, 200) || c.sub === "") return null;
  if (!isText(c.name, 200) || !isText(c.initials, 8)) return null;
  if (!isText(c.room, 120) || c.room === "") return null;
  if (c.access !== "read" && c.access !== "write" && c.access !== "purge") return null;
  if (c.aud !== "realtime") return null;
  if (!Number.isInteger(c.iat) || !Number.isInteger(c.exp)) return null;
  return c as Claims;
}

/** The token's claims if it is ours, well-formed and not expired at `nowSeconds`; null for anything else. */
export async function verifyToken(token: string, key: CryptoKey, nowSeconds: number): Promise<Claims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const header = json(parts[0]) as { alg?: unknown } | null;
  if (header?.alg !== "EdDSA") return null;
  const signature = fromBase64url(parts[2]);
  if (!signature) return null;
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, signature, signed).catch(() => false);
  if (!ok) return null;
  const claims = toClaims(json(parts[1]));
  if (!claims || claims.exp <= nowSeconds) return null;
  return claims;
}
