// Generates one 32-byte key, base64 encoded, for MASTER_KEY or
// BETTER_AUTH_SECRET. Run with: npm run key:generate
//
// randomBytes is cryptographically secure. Math.random() is NOT, and must
// never be used for anything that protects data.

import { createHash, randomBytes } from "node:crypto";

const key = randomBytes(32);
console.log(key.toString("base64"));
// The 8-hex fingerprint (same as scripts/rewrap-store-keys-args.ts): note it, the rewrap asks for it to confirm the new key.
// On stderr so stdout stays the bare key.
console.error(`fingerprint ${createHash("sha256").update(key).digest("hex").slice(0, 8)}`);
