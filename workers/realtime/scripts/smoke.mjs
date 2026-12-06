// Smoke test against a running Worker (spec realtime-cloudflare 5).
//   node scripts/smoke.mjs                 all live checks against wrangler dev (localhost:8787)
//   node scripts/smoke.mjs purge           the signed room purge the app uses when a store is deleted (0.8.10)
//   node scripts/smoke.mjs purge           the signed room purge the app uses when a store is deleted (0.8.10)
//   node scripts/smoke.mjs persist-write   then restart wrangler dev, then:
//   node scripts/smoke.mjs persist-check
// Signs tokens with SMOKE_SIGNING_KEY from .smoke.vars (a throwaway pair; see dev-keys.mjs).
// Env overrides: SMOKE_HOST, SMOKE_PROTOCOL, SMOKE_ORIGIN, SMOKE_SIGNING_KEY (for a deployed env).

import { readFileSync } from "node:fs";

import YProvider from "y-partyserver/provider";
import * as Y from "yjs";

const host = process.env.SMOKE_HOST ?? "localhost:8787";
const protocol = process.env.SMOKE_PROTOCOL ?? "ws";
const origin = process.env.SMOKE_ORIGIN ?? "http://localhost:3000";
const mode = process.argv[2] ?? "live";

function smokeVars() {
  return Object.fromEntries(
    readFileSync(new URL("../.smoke.vars", import.meta.url), "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}
const signingText = process.env.SMOKE_SIGNING_KEY ?? smokeVars().SMOKE_SIGNING_KEY;
const signingKey = await crypto.subtle.importKey("pkcs8", Buffer.from(signingText, "base64"), { name: "Ed25519" }, false, ["sign"]);

const b64url = (buf) => Buffer.from(buf).toString("base64url");
async function token(room, { sub = "u-ada", name = "Ada", initials = "A", access = "write", ttl = 600 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }));
  const body = b64url(JSON.stringify({ sub, name, initials, room, access, aud: "realtime", iat: now, exp: now + ttl }));
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, signingKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

// Node's WebSocket sends no Origin; browsers always do, and the Worker requires an allowed one.
class OriginWebSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, { protocols, headers: { Origin: origin } });
  }
}

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await wait(50);
  }
  return false;
}

/** A peer the way the app's client.ts will join: a fresh token on every (re)connect. */
function join(room, who = {}) {
  const doc = new Y.Doc();
  const seen = { hello: null, peers: [], closes: [], connects: 0 };
  const provider = new YProvider(host, room, doc, { party: "room", protocol, WebSocketPolyfill: OriginWebSocket, params: async () => ({ token: await token(room, who) }) });
  provider.on("custom-message", (raw) => {
    const m = JSON.parse(raw);
    if (m.t === "hello") seen.hello = m;
    if (m.t === "peers") seen.peers = m.peers;
  });
  provider.on("connection-close", (event) => seen.closes.push(event.code));
  provider.on("status", ({ status }) => status === "connected" && seen.connects++);
  return { doc, provider, seen };
}

/** Opens a raw socket and reports whether it got through. */
function opens(url, headers = { Origin: origin }) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.onopen = () => {
      ws.close();
      resolve(true);
    };
    ws.onerror = () => resolve(false);
  });
}

const room = () => `planogram:smokeTEST:${crypto.randomUUID()}`;
const PERSIST_ROOM = "planogram:smokeTEST:00000000-0000-4000-8000-000000000001";

if (mode === "live") {
  const r = room();
  const url = async (t) => `${protocol}://${host}/parties/room/${r}?token=${t}`;

  // C1: two writers sync both ways in a room whose name has colons.
  const a = join(r, { sub: "u-ada", name: "Ada", initials: "A" });
  const b = join(r, { sub: "u-bob", name: "Bob", initials: "B" });
  check(await until(() => a.provider.wsconnected && b.provider.wsconnected), "two writers connect");
  a.doc.getMap("m").set("from", "a");
  check(await until(() => b.doc.getMap("m").get("from") === "a"), "a's write reaches b");
  b.doc.getMap("m").set("back", "b");
  check(await until(() => a.doc.getMap("m").get("back") === "b"), "b's write reaches a");

  // C3: hello says the access; a read-only write never leaves its own doc.
  const c = join(r, { sub: "u-cat", name: "Cat", initials: "C", access: "read" });
  check(await until(() => c.seen.hello?.access === "read" && a.seen.hello?.access === "write"), "hello carries access (write / read)");
  check(await until(() => c.doc.getMap("m").get("from") === "a"), "read-only peer still receives edits");
  c.doc.getMap("m").set("sneaky", "c");
  await wait(1000);
  check(a.doc.getMap("m").get("sneaky") === undefined, "read-only write is dropped by the server");

  // C3: refusals, each a failed upgrade.
  check(await opens(await url(await token(r))), "raw socket with a good token opens");
  check(!(await opens(await url("not-a-token"))), "bad token refused");
  check(!(await opens(`${protocol}://${host}/parties/room/${r}`)), "missing token refused");
  check(!(await opens(await url(await token(room())))), "token for another room refused");
  check(!(await opens(await url(await token(r)), { Origin: "https://evil.example" })), "foreign Origin refused");
  check(!(await opens(await url(await token(r)), {})), "missing Origin refused");
  check(!(await opens(await url(await token(r, { ttl: -5 })))), "expired token refused");
  const http = await fetch(`http://${host}/parties/room/${r}`).catch(() => null);
  check(http?.status === 404, "plain HTTP to a room is a 404");

  // C5: peers are named from the token, not from what a peer puts in its awareness.
  b.provider.awareness.setLocalState({ name: "Mallory", userId: "u-boss" });
  a.provider.awareness.setLocalState({ sel: null });
  const named = () => a.seen.peers.find((p) => p.clientId === b.doc.clientID);
  check(await until(() => named()?.name === "Bob" && named()?.userId === "u-bob"), "peers name b from its token (not 'Mallory')");
  check(await until(() => b.seen.peers.some((p) => p.clientId === a.doc.clientID && p.name === "Ada")), "b sees a by name");
  b.provider.destroy();
  check(await until(() => !a.seen.peers.some((p) => p.userId === "u-bob")), "a leaving peer drops out of peers");

  // C6: an expired token closes with 4001 and the provider comes back with a fresh one.
  const d = join(r, { sub: "u-dan", name: "Dan", initials: "D", ttl: 3 });
  check(await until(() => d.provider.wsconnected), "short-token peer connects");
  check(await until(() => d.seen.closes.includes(4001), 10000), "socket closed with 4001 when its token ran out");
  check(await until(() => d.seen.connects >= 2, 10000), "provider reconnects with a fresh token");

  for (const p of [a, c, d]) p.provider.destroy();
}

if (mode === "persist-write") {
  const a = join(PERSIST_ROOM);
  check(await until(() => a.provider.wsconnected), "connects");
  a.doc.getMap("m").set("stamp", "kept");
  await wait(3000); // past the 2 s save debounce
  a.provider.destroy();
  console.log("now restart wrangler dev, then run: node scripts/smoke.mjs persist-check");
}

if (mode === "persist-check") {
  const a = join(PERSIST_ROOM);
  check(await until(() => a.doc.getMap("m").get("stamp") === "kept"), "the doc survived a restart");
  a.doc.getMap("m").delete("stamp");
  await wait(3000);
  a.provider.destroy();
}

if (mode === "purge") {
  const r = room();
  const base = `http://${host}/parties/room/${r}`;
  const post = async (bearer) => (await fetch(base, { method: "POST", headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }).catch(() => null))?.status;
  const a = join(r);
  check(await until(() => a.provider.wsconnected), "writer connects");
  a.doc.getMap("m").set("draft", "kept");
  await wait(3000); // past the 2 s save debounce
  check((await post(null)) === 403, "unsigned POST is a 403");
  check((await post(await token(r, { access: "write" }))) === 403, "a write token cannot purge");
  check((await post(await token(room(), { access: "purge", ttl: 60 }))) === 403, "a purge token for another room is a 403");
  check(!(await opens(`${protocol}://${host}/parties/room/${r}?token=${await token(r, { access: "purge", ttl: 60 })}`)), "a purge token opens no socket");
  check((await post(await token(r, { access: "purge", ttl: 60, sub: "system" }))) === 204, "a signed purge is a 204");
  check(await until(() => a.seen.closes.includes(4003)), "the open socket is closed (4003)");
  a.provider.destroy();
  const b = join(r);
  check(await until(() => b.provider.wsconnected), "a new peer joins the purged room");
  await wait(1000);
  check(b.doc.getMap("m").get("draft") === undefined, "the room reloads empty");
  b.provider.destroy();
}

console.log(failures.length ? `\n${failures.length} failed` : "\nall ok");
process.exit(failures.length ? 1 : 0);
