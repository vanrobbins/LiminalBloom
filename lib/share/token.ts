// The secret in a public share link (spec 0.7.6 §3): 32 random bytes, base64url, so 43 characters. Only its
// sha-256 hash is stored; the secret itself is shown once, when the link is made.

import { createHash, randomBytes } from "node:crypto";

export const makeToken = (): string => randomBytes(32).toString("base64url");

/** sha-256 hex: what `planogram_share_links.token_hash` holds. */
export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

/** Anything else never reaches the database or the Worker's forward. */
export const isTokenShape = (token: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(token);
