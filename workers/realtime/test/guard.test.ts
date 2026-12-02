import { beforeAll, describe, expect, it } from "vitest";

import { checkConnect, checkToken, CLAIMS_HEADER, forwardedClaims, type GuardEnv, originAllowed } from "../src/guard";
import { importPrivate, makeKeyPair, signToken } from "./sign";

const ROOM = "planogram:abcDEF12:6f1c9a8e-1d2b-4c3d-8e9f-0a1b2c3d4e5f";
const now = () => Math.floor(Date.now() / 1000);

let env: GuardEnv;
let priv: CryptoKey;

beforeAll(async () => {
  const pair = await makeKeyPair();
  env = { REALTIME_PUBLIC_KEY: pair.publicKey, ALLOWED_ORIGINS: "https://liminalbloom.app, http://localhost:3000" };
  priv = await importPrivate(pair.privateKey);
});

const token = (room = ROOM) => signToken({ sub: "u1", name: "Ada", initials: "A", room, access: "read", aud: "realtime", iat: now(), exp: now() + 600 }, priv);
const req = (query: string, origin: string | null = "https://liminalbloom.app") =>
  new Request(`https://realtime.liminalbloom.app/parties/room/${ROOM}?${query}`, { headers: origin ? { Origin: origin } : {} });

describe("originAllowed", () => {
  it("accepts only listed origins, exactly", () => {
    expect(originAllowed(req(""), env)).toBe(true);
    expect(originAllowed(req("", "http://localhost:3000"), env)).toBe(true);
    expect(originAllowed(req("", "https://liminalbloom.app.evil.com"), env)).toBe(false);
    expect(originAllowed(req("", null), env)).toBe(false);
  });

  it("matches a * entry within one host label run, never across dots or into another team", () => {
    const preview = { ...env, ALLOWED_ORIGINS: "http://localhost:3000, https://liminalbloom-*-vanrobbins-projects.vercel.app" };
    expect(originAllowed(req("", "https://liminalbloom-git-feature-realtime-cl-fdd911-vanrobbins-projects.vercel.app"), preview)).toBe(true);
    expect(originAllowed(req("", "https://liminalbloom-abc123xyz-vanrobbins-projects.vercel.app"), preview)).toBe(true);
    expect(originAllowed(req("", "https://liminalbloom-x-vanrobbins-projects.vercel.app.evil.com"), preview)).toBe(false);
    expect(originAllowed(req("", "https://liminalbloom-x.evil.com-vanrobbins-projects.vercel.app"), preview)).toBe(false);
    expect(originAllowed(req("", "https://liminalbloom-x-other-team.vercel.app"), preview)).toBe(false);
    expect(originAllowed(req("", "http://liminalbloom-x-vanrobbins-projects.vercel.app"), preview)).toBe(false);
    expect(originAllowed(req("", "https://liminalbloom--vanrobbins-projects.vercel.app"), preview)).toBe(false);
  });
});

describe("checkToken", () => {
  it("accepts a token for this room", async () => {
    expect(await checkToken(req(`token=${await token()}`), ROOM, env)).toMatchObject({ sub: "u1", room: ROOM });
  });

  it("refuses a token for another room", async () => {
    expect(await checkToken(req(`token=${await token("store:abcDEF12")}`), ROOM, env)).toBeNull();
  });

  it("refuses an encoded variant of the room name", async () => {
    expect(await checkToken(req(`token=${await token()}`), encodeURIComponent(ROOM), env)).toBeNull();
  });

  it("refuses when there is no token or no key configured", async () => {
    expect(await checkToken(req(""), ROOM, env)).toBeNull();
    expect(await checkToken(req(`token=${await token()}`), ROOM, { ...env, REALTIME_PUBLIC_KEY: "" })).toBeNull();
  });

  it("refuses, without throwing, when the configured key is not a key", async () => {
    expect(await checkToken(req(`token=${await token()}`), ROOM, { ...env, REALTIME_PUBLIC_KEY: "bm90IGEga2V5" })).toBeNull();
  });
});

describe("checkToken during a key swap (REALTIME_PUBLIC_KEY_PREVIOUS)", () => {
  it("accepts a token signed by the previous key, and still the current one", async () => {
    const next = await makeKeyPair();
    const swapped = { ...env, REALTIME_PUBLIC_KEY: next.publicKey, REALTIME_PUBLIC_KEY_PREVIOUS: env.REALTIME_PUBLIC_KEY };
    expect(await checkToken(req(`token=${await token()}`), ROOM, swapped)).toMatchObject({ sub: "u1" });
    const fresh = await signToken({ sub: "u2", name: "Bo", initials: "B", room: ROOM, access: "read", aud: "realtime", iat: now(), exp: now() + 600 }, await importPrivate(next.privateKey));
    expect(await checkToken(req(`token=${fresh}`), ROOM, swapped)).toMatchObject({ sub: "u2" });
  });

  it("refuses a token signed by a third key, and the previous key's room check still holds", async () => {
    const third = await makeKeyPair();
    const swapped = { ...env, REALTIME_PUBLIC_KEY: (await makeKeyPair()).publicKey, REALTIME_PUBLIC_KEY_PREVIOUS: env.REALTIME_PUBLIC_KEY };
    const stranger = await signToken({ sub: "u3", name: "Cy", initials: "C", room: ROOM, access: "read", aud: "realtime", iat: now(), exp: now() + 600 }, await importPrivate(third.privateKey));
    expect(await checkToken(req(`token=${stranger}`), ROOM, swapped)).toBeNull();
    expect(await checkToken(req(`token=${await token("store:abcDEF12")}`), ROOM, swapped)).toBeNull();
  });

  it("refuses the old key once the previous one is removed", async () => {
    const after = { ...env, REALTIME_PUBLIC_KEY: (await makeKeyPair()).publicKey };
    expect(await checkToken(req(`token=${await token()}`), ROOM, after)).toBeNull();
  });

  it("does not let a broken previous key refuse the current one", async () => {
    expect(await checkToken(req(`token=${await token()}`), ROOM, { ...env, REALTIME_PUBLIC_KEY_PREVIOUS: "bm90IGEga2V5" })).toMatchObject({ sub: "u1" });
  });
});

describe("checkConnect", () => {
  it("forwards a good socket with its claims attached", async () => {
    const out = await checkConnect(req(`token=${await token()}`), ROOM, env);
    expect(out).toBeInstanceOf(Request);
    expect(forwardedClaims(out as Request)).toMatchObject({ sub: "u1", room: ROOM, access: "read" });
  });

  it("refuses others with a bare 403", async () => {
    const refused = (await checkConnect(req(`token=${await token()}`, "https://evil.example"), ROOM, env)) as Response;
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe("");
    expect(((await checkConnect(req("token=nope"), ROOM, env)) as Response).status).toBe(403);
  });

  it("replaces claims a client tried to send itself", async () => {
    const forged = new Request(req(`token=${await token()}`), { headers: { Origin: "https://liminalbloom.app", [CLAIMS_HEADER]: JSON.stringify({ sub: "boss", access: "write", exp: 9e9 }) } });
    const out = (await checkConnect(forged, ROOM, env)) as Request;
    expect(forwardedClaims(out)).toMatchObject({ sub: "u1", access: "read" });
  });
});

describe("forwardedClaims", () => {
  it("is null without the header or with junk in it", () => {
    expect(forwardedClaims(new Request("https://x/"))).toBeNull();
    expect(forwardedClaims(new Request("https://x/", { headers: { [CLAIMS_HEADER]: "{not json" } }))).toBeNull();
  });
});
