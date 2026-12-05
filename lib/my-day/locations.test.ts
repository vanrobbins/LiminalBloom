import { describe, expect, it } from "vitest";

import { locationWords, taskLocation } from "./locations";

const task = { fixtureId: "f1", fixtureName: "Table 1", adjustmentId: null as string | null };

describe("taskLocation", () => {
  it("names a planogram by fixture and zone and links it", () => {
    expect(taskLocation(task, "Women's")).toEqual({ words: "Table 1 · Women's", href: "/planograms/f1" });
  });
  it("leads with Quick Adjust and links its page", () => {
    expect(taskLocation({ ...task, adjustmentId: "a1" }, "Women's")).toEqual({ words: "Quick Adjust · Table 1 · Women's", href: "/planograms/f1/adjust" });
  });
  it("is the fixture alone with no zone", () => {
    expect(taskLocation(task, null)?.words).toBe("Table 1");
    expect(locationWords({ fixtureName: "Table 1", zoneName: null, quickAdjust: true })).toBe("Quick Adjust · Table 1");
  });
  it("is nothing when no planogram is linked", () => {
    expect(taskLocation({ fixtureId: null, fixtureName: null, adjustmentId: null }, "Women's")).toBeNull();
  });
});
