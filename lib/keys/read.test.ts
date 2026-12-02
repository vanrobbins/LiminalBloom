import { describe, expect, it } from "vitest";

import { keyLineText } from "./read";

describe("keyLineText", () => {
  it("says version 1 was made with the store", () => {
    expect(keyLineText({ version: 1, madeAt: new Date("2026-12-02T18:00:00Z"), by: null }, "America/New_York")).toBe("Key version 1 · made when the store was created");
  });

  it("names the day in the store's zone and who rotated it", () => {
    expect(keyLineText({ version: 3, madeAt: new Date("2026-12-02T18:00:00Z"), by: "Jo" }, "America/New_York")).toBe("Key version 3 · made Dec 2 by Jo");
    // 02:00 UTC on the 3rd is still the 2nd in New York.
    expect(keyLineText({ version: 2, madeAt: new Date("2026-12-03T02:00:00Z"), by: null }, "America/New_York")).toBe("Key version 2 · made Dec 2");
  });
});
