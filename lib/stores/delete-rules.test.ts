import { describe, expect, it } from "vitest";

import { nameMatches, whatGoes } from "./delete-rules";

describe("nameMatches", () => {
  it("ignores case and outer space, and nothing else", () => {
    expect(nameMatches("  downtown ", "Downtown")).toBe(true);
    expect(nameMatches("Downtown", "Downtown")).toBe(true);
    expect(nameMatches("Down town", "Downtown")).toBe(false);
    expect(nameMatches("Downtown 2", "Downtown")).toBe(false);
  });

  it("never matches an empty or non-text name", () => {
    expect(nameMatches("", "")).toBe(false);
    expect(nameMatches("   ", "  ")).toBe(false);
    expect(nameMatches(null, "Downtown")).toBe(false);
    expect(nameMatches(5, "5")).toBe(false);
  });
});

describe("whatGoes", () => {
  it("counts a standalone store's things, singular and plural", () => {
    expect(whatGoes({ products: 412, planograms: 38, fixtures: 9, people: 9 }, false)).toBe("412 products, 38 planograms, 9 people's access, its stock history and its images");
    expect(whatGoes({ products: 1, planograms: 1, fixtures: 0, people: 1 }, false)).toBe("1 product, 1 planogram, 1 person's access, its stock history and its images");
  });

  it("says the company catalog stays for a company store, and for no counts", () => {
    expect(whatGoes({ products: 4, planograms: 1, fixtures: 1, people: 2 }, true)).toBe("its stock, places and images (the company catalog stays)");
    expect(whatGoes(null, false)).toBe("its stock, places and images (the company catalog stays)");
  });
});
