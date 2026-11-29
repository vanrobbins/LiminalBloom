import { describe, expect, it } from "vitest";

import { productDetails } from "./display";

describe("product details", () => {
  it("joins brand, style and colour with a middle dot", () => {
    expect(productDetails({ brand: "Levi's", styleNumber: "501-1234", color: "Indigo" })).toBe("Levi's · 501-1234 · Indigo");
  });

  it("leaves out a missing brand", () => {
    expect(productDetails({ brand: null, styleNumber: "HRP-01", color: "Black" })).toBe("HRP-01 · Black");
  });

  it("leaves out a missing style", () => {
    expect(productDetails({ brand: "Levi's", styleNumber: null, color: "Black" })).toBe("Levi's · Black");
  });

  it("leaves out both a missing brand and a missing style", () => {
    expect(productDetails({ brand: null, styleNumber: null, color: "Black" })).toBe("Black");
  });

  it("shows nothing for a blank part and no dash where a part is gone", () => {
    expect(productDetails({ brand: "  ", styleNumber: null, color: null })).toBe("");
    expect(productDetails({ brand: null, styleNumber: null, color: "Red" })).not.toContain("-");
    expect(productDetails({ brand: "Acme", styleNumber: null, color: null })).toBe("Acme");
  });
});
