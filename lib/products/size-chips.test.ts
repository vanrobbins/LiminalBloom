import { describe, expect, it } from "vitest";

import { sizeChips } from "./size-chips";

describe("sizeChips", () => {
  it("expands a letter range along the ladder", () => {
    expect(sizeChips("XS–XL")).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(sizeChips("s - m")).toEqual(["S", "M"]);
  });

  it("expands a short number range by one and a long one by two", () => {
    expect(sizeChips("28–32")).toEqual(["28", "29", "30", "31", "32"]);
    expect(sizeChips("24–34")).toHaveLength(11);
    expect(sizeChips("24–40")).toEqual(["24", "26", "28", "30", "32", "34", "36", "38", "40"]);
  });

  it("splits lists, drops repeats, and keeps anything else as one chip", () => {
    expect(sizeChips("S, M, L / M")).toEqual(["S", "M", "L"]);
    expect(sizeChips("One size")).toEqual(["One size"]);
    expect(sizeChips("XL–XS")).toEqual(["XL", "XS"]);
  });

  it("is empty for no text", () => {
    expect(sizeChips("")).toEqual([]);
    expect(sizeChips("  ")).toEqual([]);
  });
});
