import { describe, expect, it } from "vitest";

import { cellText } from "./read";

describe("cellText", () => {
  it("rounds a computed price to 2 decimals and keeps text and whole numbers as they are", () => {
    expect(cellText(29.990000000000002)).toBe("29.99");
    expect(cellText(48.5)).toBe("48.5");
    expect(cellText(1234)).toBe("1234");
    expect(cellText("00123")).toBe("00123");
    expect(cellText(null)).toBe("");
  });
});
