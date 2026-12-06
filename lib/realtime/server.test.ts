import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The Worker's own verifier and reference key maker: a token from issueToken must pass the exact
// check the Worker runs (spec realtime-cloudflare 2.3).
import { publicKey, verifyToken } from "../../workers/realtime/src/token";
import { makeKeyPair } from "../../workers/realtime/test/sign";

import { issuePurgeToken, issueToken, PURGE_TTL_SECONDS, TOKEN_TTL_SECONDS } from "./server";

const person = { userId: "u1", name: "Ada Lovelace", initials: "AL" };
const NOW = 1_800_000_000;

let pair: { publicKey: string; privateKey: string };

beforeAll(async () => {
  pair = await makeKeyPair();
});

async function verified(body: string, now = NOW) {
  const { token } = JSON.parse(body) as { token: string };
  return verifyToken(token, await publicKey(pair.publicKey), now);
}

describe("issueToken", () => {
  beforeEach(() => {
    vi.stubEnv("REALTIME_SIGNING_KEY", pair.privateKey);
  });

  it("signs a token the Worker accepts, for exactly one room, with write access", async () => {
    const res = await issueToken(person, "store:x", "write", NOW);
    expect(res.status).toBe(200);
    expect(await verified(res.body)).toEqual({ sub: "u1", name: "Ada Lovelace", initials: "AL", room: "store:x", access: "write", aud: "realtime", iat: NOW, exp: NOW + TOKEN_TTL_SECONDS });
  });

  it("carries read access for a read token", async () => {
    expect(await verified((await issueToken(person, "store:x", "read", NOW)).body)).toMatchObject({ access: "read" });
  });

  it("expires after the token lifetime", async () => {
    const res = await issueToken(person, "store:x", "read", NOW);
    expect(await verified(res.body, NOW + TOKEN_TTL_SECONDS)).toBeNull();
  });

  it("is not accepted under another key", async () => {
    const other = await makeKeyPair();
    const { token } = JSON.parse((await issueToken(person, "store:x", "write", NOW)).body) as { token: string };
    expect(await verifyToken(token, await publicKey(other.publicKey), NOW)).toBeNull();
  });
});

describe("issuePurgeToken", () => {
  beforeEach(() => {
    vi.stubEnv("REALTIME_SIGNING_KEY", pair.privateKey);
  });

  it("signs a minute-long purge token for one room that the Worker's verifier accepts", async () => {
    const token = await issuePurgeToken("store:x", NOW);
    const claims = await verifyToken(token ?? "", await publicKey(pair.publicKey), NOW);
    expect(claims).toMatchObject({ sub: "system", room: "store:x", access: "purge", aud: "realtime", exp: NOW + PURGE_TTL_SECONDS });
    expect(PURGE_TTL_SECONDS).toBe(60);
    expect(await verifyToken(token ?? "", await publicKey(pair.publicKey), NOW + PURGE_TTL_SECONDS)).toBeNull();
  });
});
