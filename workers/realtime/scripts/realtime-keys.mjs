// Makes the Ed25519 pair for one deployed env (spec realtime-cloudflare 2.3) and prints nothing secret.
//   node scripts/realtime-keys.mjs dev|prod [--next]
// With --next it writes .keys.<env>.next instead and leaves .keys.<env> alone (a swap, spec 0.7.8 6.2: the new public key goes to the
// Worker, then the signing key to Vercel, then the old public key is removed 15 minutes later).
// Writes .keys.<env> (git-ignored): REALTIME_PUBLIC_KEY and REALTIME_SIGNING_KEY.
//   Public  -> `wrangler secret put REALTIME_PUBLIC_KEY` (piped from the file, see the plan's C7).
//   Private -> Vercel REALTIME_SIGNING_KEY only. Never commit it or paste it into docs or chat.

import { existsSync, writeFileSync } from "node:fs";

const [env, ...flags] = process.argv.slice(2);
const next = flags.includes("--next");
if ((env !== "dev" && env !== "prod") || flags.some((f) => f !== "--next")) {
  console.error("usage: node scripts/realtime-keys.mjs dev|prod [--next]");
  process.exit(1);
}
const name = next ? `.keys.${env}.next` : `.keys.${env}`;
const file = new URL(`../${name}`, import.meta.url);
if (existsSync(file)) {
  console.error(`${name} already exists; delete it first to make a new pair${next ? "" : " (the deployed Worker would need the new public key too)"}`);
  process.exit(1);
}
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const b64 = (buf) => Buffer.from(buf).toString("base64");
writeFileSync(file, `REALTIME_PUBLIC_KEY=${b64(await crypto.subtle.exportKey("spki", pair.publicKey))}\nREALTIME_SIGNING_KEY=${b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey))}\n`, { mode: 0o600 });
console.log(`wrote ${name}`);
