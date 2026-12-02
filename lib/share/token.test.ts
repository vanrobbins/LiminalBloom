import { describe, expect, it } from "vitest";

import { hashToken, isTokenShape, makeToken } from "./token";

describe("share tokens", () => {
  it("makes 43 base64url characters that differ each time", () => {
    const a = makeToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isTokenShape(a)).toBe(true);
    expect(makeToken()).not.toBe(a);
  });

  it("hashes to sha-256 hex, the same way each time, never the secret", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const t = makeToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
  });

  it("recognises only the exact shape", () => {
    const ok = "A".repeat(43);
    expect(isTokenShape(ok)).toBe(true);
    expect(isTokenShape("A".repeat(42))).toBe(false);
    expect(isTokenShape("A".repeat(44))).toBe(false);
    expect(isTokenShape(`${"A".repeat(42)}=`)).toBe(false);
    expect(isTokenShape(`${"A".repeat(42)}/`)).toBe(false);
    expect(isTokenShape(`${ok}\n`)).toBe(false);
    expect(isTokenShape("")).toBe(false);
  });
});
