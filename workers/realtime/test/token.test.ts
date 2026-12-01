import { beforeAll, describe, expect, it } from "vitest";

import { publicKey, verifyToken } from "../src/token";
import { importPrivate, makeKeyPair, signToken } from "./sign";

const NOW = 1_800_000_000;
const claims = { sub: "user-1", name: "Ada Lovelace", initials: "AL", room: "store:abcDEF12", access: "write", aud: "realtime", iat: NOW, exp: NOW + 600 };

let pub: CryptoKey;
let priv: CryptoKey;
let otherPriv: CryptoKey;

beforeAll(async () => {
  const pair = await makeKeyPair();
  pub = await publicKey(pair.publicKey);
  priv = await importPrivate(pair.privateKey);
  otherPriv = await importPrivate((await makeKeyPair()).privateKey);
});

describe("verifyToken", () => {
  it("returns the claims of a good token", async () => {
    expect(await verifyToken(await signToken(claims, priv), pub, NOW)).toEqual(claims);
  });

  it("refuses a token signed by another key", async () => {
    expect(await verifyToken(await signToken(claims, otherPriv), pub, NOW)).toBeNull();
  });

  it("refuses an expired token, including at the exact second", async () => {
    const token = await signToken(claims, priv);
    expect(await verifyToken(token, pub, NOW + 600)).toBeNull();
    expect(await verifyToken(token, pub, NOW + 599)).not.toBeNull();
  });

  it("refuses another audience or alg", async () => {
    expect(await verifyToken(await signToken({ ...claims, aud: "other" }, priv), pub, NOW)).toBeNull();
    expect(await verifyToken(await signToken(claims, priv, { alg: "none" }), pub, NOW)).toBeNull();
  });

  it("refuses a changed payload under the original signature", async () => {
    const [head, , sig] = (await signToken(claims, priv)).split(".");
    const body = (await signToken({ ...claims, access: "write", room: "store:otherROOM1" }, priv)).split(".")[1];
    expect(await verifyToken(`${head}.${body}.${sig}`, pub, NOW)).toBeNull();
  });

  it("refuses missing or badly shaped claims", async () => {
    for (const bad of [{ ...claims, sub: "" }, { ...claims, access: "admin" }, { ...claims, exp: "later" }, { ...claims, room: undefined }]) {
      expect(await verifyToken(await signToken(bad, priv), pub, NOW)).toBeNull();
    }
  });

  it("refuses malformed text", async () => {
    for (const bad of ["", "a.b", "a.b.c.d", "!!.??.**", "e30.e30.e30"]) {
      expect(await verifyToken(bad, pub, NOW)).toBeNull();
    }
  });
});
