import { describe, expect, it } from "vitest";

import { formatSealed, parseSealed } from "./seal-format";

describe("sealed value format", () => {
  it("round-trips the version and body", () => {
    expect(formatSealed(3, "abc+/=")).toBe("k3.abc+/=");
    expect(parseSealed(formatSealed(12, "abc+/="))).toEqual({ version: 12, body: "abc+/=" });
  });

  it("refuses a value with no version, a bad one, or an empty body", () => {
    for (const bad of ["abcdef==", "k.abc", "k0.abc", "kx.abc", "k1abc", "k1.", "K1.abc", "k-1.abc"]) {
      expect(() => parseSealed(bad), bad).toThrow(/no key version/);
    }
  });
});
