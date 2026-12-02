import { describe, expect, it } from "vitest";

import { parseArgs, parseRewrapFile } from "./rewrap-store-keys-args";

const key = (n: number) => Buffer.alloc(32, n).toString("base64");

describe("parseArgs", () => {
  it("accepts nothing or --prod, and refuses anything else without echoing a value", () => {
    expect(parseArgs([])).toEqual({ prod: false });
    expect(parseArgs(["--prod"])).toEqual({ prod: true });
    const refused = parseArgs([key(1)]);
    expect("error" in refused && refused.error).not.toContain(key(1));
    expect(parseArgs(["--from"])).toHaveProperty("error");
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
