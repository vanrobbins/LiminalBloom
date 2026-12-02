import { describe, expect, it } from "vitest";

import { fingerprint, fingerprintMatches, parseArgs, parseRewrapFile } from "./rewrap-store-keys-args";

const key = (n: number) => Buffer.alloc(32, n).toString("base64");

describe("parseArgs", () => {
  it("accepts nothing or --prod, and refuses anything else without echoing a value", () => {
    expect(parseArgs([])).toEqual({ prod: false, check: false });
    expect(parseArgs(["--prod"])).toEqual({ prod: true, check: false });
    expect(parseArgs(["--check"])).toEqual({ prod: false, check: true });
    expect(parseArgs(["--prod", "--check"])).toEqual({ prod: true, check: true });
    const refused = parseArgs([key(1)]);
    expect("error" in refused && refused.error).not.toContain(key(1));
    expect(parseArgs(["--from"])).toHaveProperty("error");
  });

  it("never echoes an unknown option, even one that looks like a flag carrying a key", () => {
    for (const bad of [`--${key(1)}`, `--from=${key(1)}`, key(1)]) {
      expect(parseArgs([bad])).toEqual({ error: expect.stringMatching(/^Unknown option\./) });
      const refused = parseArgs([bad]);
      expect("error" in refused && refused.error).not.toContain(key(1));
      expect("error" in refused && refused.error).not.toContain("--from");
    }
  });

  it("reads --expect as 8 hex, with a space or =, and refuses anything else without echoing it", () => {
    expect(parseArgs(["--prod", "--check", "--expect", "AB12cd34"])).toEqual({ prod: true, check: true, expect: "ab12cd34" });
    expect(parseArgs(["--expect=ab12cd34"])).toEqual({ prod: false, check: false, expect: "ab12cd34" });
    for (const bad of [["--expect"], ["--expect", "xyz"], [`--expect=${key(1)}`]]) {
      const refused = parseArgs(bad);
      expect(refused).toHaveProperty("error");
      expect("error" in refused && refused.error).not.toContain(key(1));
    }
  });
});

describe("fingerprint", () => {
  it("is 8 hex, the same for the same key, different for another, and not the key", () => {
    expect(fingerprint(Buffer.alloc(32, 1))).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint(Buffer.alloc(32, 1))).toBe(fingerprint(Buffer.alloc(32, 1)));
    expect(fingerprint(Buffer.alloc(32, 1))).not.toBe(fingerprint(Buffer.alloc(32, 2)));
    expect(Buffer.alloc(32, 1).toString("base64")).not.toContain(fingerprint(Buffer.alloc(32, 1)));
  });
});

describe("fingerprintMatches", () => {
  it("accepts the new key's fingerprint, not another key's, nothing, or a swapped one", () => {
    const [oldKey, newKey] = [Buffer.alloc(32, 1), Buffer.alloc(32, 2)];
    expect(fingerprintMatches(` ${fingerprint(newKey).toUpperCase()} `, newKey)).toBe(true);
    expect(fingerprintMatches(fingerprint(oldKey), newKey)).toBe(false);
    expect(fingerprintMatches("", newKey)).toBe(false);
    expect(fingerprintMatches(undefined, newKey)).toBe(false);
  });
});

describe("parseRewrapFile", () => {
  it("reads both keys", () => {
    const parsed = parseRewrapFile(`REWRAP_FROM=${key(1)}\nREWRAP_TO="${key(2)}"\n`);
    expect(parsed).toEqual({ from: Buffer.alloc(32, 1), to: Buffer.alloc(32, 2) });
  });

  it("names the missing, short or identical key without printing it", () => {
    expect(parseRewrapFile(`REWRAP_TO=${key(2)}`)).toEqual({ error: ".keys.rewrap has no REWRAP_FROM." });
    expect(parseRewrapFile(`REWRAP_FROM=${key(1)}`)).toEqual({ error: ".keys.rewrap has no REWRAP_TO." });
    expect(parseRewrapFile(`REWRAP_FROM=${key(1)}\nREWRAP_TO=${Buffer.alloc(8).toString("base64")}`)).toEqual({ error: "REWRAP_TO must be 32 bytes, base64 encoded; got 8." });
    expect(parseRewrapFile(`REWRAP_FROM=${key(1)}\nREWRAP_TO=${key(1)}`)).toEqual({ error: "REWRAP_FROM and REWRAP_TO are the same key." });
  });
});
