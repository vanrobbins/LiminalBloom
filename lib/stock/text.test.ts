import { describe, expect, it } from "vitest";

import { replacesText, totalsText } from "./text";

describe("stock log texts", () => {
  it("writes the totals line", () => {
    expect(totalsText({ products: 112, onHand: 1204, sold: 318, hasOnHand: true, hasSold: true, skipped: 6 })).toBe("112 products · 1,204 on hand · 318 sold · 6 rows skipped");
  });
  it("leaves out what has nothing to say and uses singulars", () => {
    expect(totalsText({ products: 1, onHand: 0, sold: 0, hasOnHand: false, hasSold: true, skipped: 1 })).toBe("1 product · 0 sold · 1 row skipped");
    expect(totalsText({ products: 2, onHand: 5, sold: 0, hasOnHand: true, hasSold: false, skipped: 0 })).toBe("2 products · 5 on hand");
  });
  it("says who a log replaces, on the weekday in the store's zone", () => {
    expect(replacesText("Jo", new Date("2026-12-02T03:00:00Z"), "America/Los_Angeles")).toBe("Replaces the log Jo sent Tue");
  });
});
