// Makes the Ed25519 pair for one deployed env (spec realtime-cloudflare 2.3) and prints nothing secret.
//   node scripts/realtime-keys.mjs dev|prod
// Writes .keys.<env> (git-ignored): REALTIME_PUBLIC_KEY and REALTIME_SIGNING_KEY.
//   Public  -> `wrangler secret put REALTIME_PUBLIC_KEY` (piped from the file, see the plan's C7).
//   Private -> Vercel REALTIME_SIGNING_KEY only. Never commit it or paste it into docs or chat.

import { existsSync, writeFileSync } from "node:fs";

const env = process.argv[2];
if (env !== "dev" && env !== "prod") {
  console.error("usage: node scripts/realtime-keys.mjs dev|prod");
  process.exit(1);
}
const file = new URL(`../.keys.${env}`, import.meta.url);
if (existsSync(file)) {
  console.error(`.keys.${env} already exists; delete it first to make a new pair (the deployed Worker would need the new public key too)`);
  process.exit(1);
}
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const b64 = (buf) => Buffer.from(buf).toString("base64");
writeFileSync(file, `REALTIME_PUBLIC_KEY=${b64(await crypto.subtle.exportKey("spki", pair.publicKey))}\nREALTIME_SIGNING_KEY=${b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey))}\n`, { mode: 0o600 });
console.log(`wrote .keys.${env}`);
