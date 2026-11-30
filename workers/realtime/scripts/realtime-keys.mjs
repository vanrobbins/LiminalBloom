// Prints a fresh Ed25519 pair for room tokens (spec realtime-cloudflare 2.3). Run only at deploy.
// Public  -> the Worker's REALTIME_PUBLIC_KEY (wrangler.jsonc vars; it is public).
// Private -> Vercel REALTIME_SIGNING_KEY only. Never commit it or paste it into docs.

const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
const b64 = (buf) => Buffer.from(buf).toString("base64");
console.log(`REALTIME_PUBLIC_KEY=${b64(await crypto.subtle.exportKey("spki", pair.publicKey))}`);
console.log(`REALTIME_SIGNING_KEY=${b64(await crypto.subtle.exportKey("pkcs8", pair.privateKey))}`);
