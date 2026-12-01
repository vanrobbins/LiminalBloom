// Writes a throwaway pair for local `wrangler dev` and the smoke script, both git-ignored:
//   .dev.vars    REALTIME_PUBLIC_KEY   (read by wrangler dev)
//   .smoke.vars  SMOKE_SIGNING_KEY     (read only by scripts/smoke.mjs; the Worker never sees it)
// This pair is for this machine only; deployed envs get their own from realtime-keys.mjs.

import { existsSync, writeFileSync } from "node:fs";

const devVars = new URL("../.dev.vars", import.meta.url);
const smokeVars = new URL("../.smoke.vars", import.meta.url);
if (existsSync(smokeVars) && !process.argv.includes("--force")) {
  console.log(".smoke.vars already exists (pass --force to replace both files)");
  process.exit(0);
}
const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const b64 = (buf) => Buffer.from(buf).toString("base64");
writeFileSync(devVars, `REALTIME_PUBLIC_KEY=${b64(await crypto.subtle.exportKey("spki", pair.publicKey))}\n`);
writeFileSync(smokeVars, `SMOKE_SIGNING_KEY=${b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey))}\n`);
console.log("wrote .dev.vars and .smoke.vars (restart wrangler dev to pick them up)");
