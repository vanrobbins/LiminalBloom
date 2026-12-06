import { describe, expect, it } from "vitest";

import { agreePath } from "./agree-path";

describe("agreePath", () => {
  it("carries a safe path, encoded", () => {
    expect(agreePath("/products?q=a&b=1")).toBe(`/agree?next=${encodeURIComponent("/products?q=a&b=1")}`);
  });
  it("is bare for nothing, an unsafe address, a sign-in page or /agree itself", () => {
    for (const asked of [null, undefined, "", "//evil.example", "https://evil.example", "/sign-in", "/agree", "/agree?next=/x"]) {
      expect(agreePath(asked), String(asked)).toBe("/agree");
    }
  });
});
