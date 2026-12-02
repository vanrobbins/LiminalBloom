import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { generateKey } from "@/lib/crypto";

import { masterKeys, unwrapStoreKey, wrapStoreKey } from "./master";

const saved = { current: process.env.MASTER_KEY, previous: process.env.MASTER_KEY_PREVIOUS };
const b64 = (key: Buffer) => key.toString("base64");
const OLD = generateKey();
const NEW = generateKey();

beforeEach(() => {
  process.env.MASTER_KEY = b64(OLD);
  delete process.env.MASTER_KEY_PREVIOUS;
});
afterEach(() => {
  process.env.MASTER_KEY = saved.current;
  if (saved.previous === undefined) delete process.env.MASTER_KEY_PREVIOUS;
  else process.env.MASTER_KEY_PREVIOUS = saved.previous;
});

describe("masterKeys", () => {
  it("works with no previous key, and ignores an empty one", () => {
    expect(masterKeys()).toEqual({ current: OLD });
    process.env.MASTER_KEY_PREVIOUS = "  ";
    expect(masterKeys().previous).toBeUndefined();
  });

  it("reads the previous key when set", () => {
    process.env.MASTER_KEY_PREVIOUS = b64(NEW);
    expect(masterKeys().previous).toEqual(NEW);
  });

  it("refuses a wrong-length key, naming the variable and not the value", () => {
    process.env.MASTER_KEY_PREVIOUS = b64(Buffer.alloc(8, 7));
    expect(() => masterKeys()).toThrow(/MASTER_KEY_PREVIOUS must be 32 bytes.*got 8/);
    process.env.MASTER_KEY = b64(Buffer.alloc(8, 7));
    expect(() => masterKeys()).toThrow(/^MASTER_KEY must be 32 bytes/);
  });
});

describe("wrapStoreKey and unwrapStoreKey", () => {
  it("round-trips under the current key", () => {
    expect(unwrapStoreKey("s1", wrapStoreKey("s1", "raw"))).toBe("raw");
  });

  it("opens a key wrapped by the previous master key after the swap, and wraps new ones with the current", () => {
    const wrappedOld = wrapStoreKey("s1", "raw");
    process.env.MASTER_KEY = b64(NEW);
    process.env.MASTER_KEY_PREVIOUS = b64(OLD);
    expect(unwrapStoreKey("s1", wrappedOld)).toBe("raw");
    const wrappedNew = wrapStoreKey("s1", "raw2");
    delete process.env.MASTER_KEY_PREVIOUS;
    expect(unwrapStoreKey("s1", wrappedNew)).toBe("raw2");
  });

  it("wraps a new key even when MASTER_KEY_PREVIOUS is garbage", () => {
    process.env.MASTER_KEY_PREVIOUS = "not-a-key";
    const wrapped = wrapStoreKey("s1", "raw");
    delete process.env.MASTER_KEY_PREVIOUS;
    expect(unwrapStoreKey("s1", wrapped)).toBe("raw");
  });

  it("refuses a key wrapped by neither, and an old key once the previous is removed", () => {
    const wrappedOld = wrapStoreKey("s1", "raw");
    process.env.MASTER_KEY = b64(NEW);
    expect(() => unwrapStoreKey("s1", wrappedOld)).toThrow();
    process.env.MASTER_KEY_PREVIOUS = b64(generateKey());
    expect(() => unwrapStoreKey("s1", wrappedOld)).toThrow();
  });
});
