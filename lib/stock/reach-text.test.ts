import { describe, expect, it } from "vitest";

import { reachText, scopeOf, sentRowText, sentText, stockTotalsText, type ReachGroup } from "./reach-text";

const all = (carry: number, skippedNames: string[] = []): ReachGroup[] => [{ key: "all", name: "All", carry, skippedNames }];
const volumes: ReachGroup[] = [
  { key: "h", name: "High", carry: 3, skippedNames: ["Northgate"] },
  { key: "l", name: "Low", carry: 1, skippedNames: [] },
  { key: "none", name: "No volume group", carry: 2, skippedNames: [] },
];

describe("reachText", () => {
  it("same for every store, plural and singular, with the stores that don't carry it", () => {
    expect(reachText(all(6, ["A", "B"]), { all: 12 }, false, "High")).toBe("12 to each of 6 stores (72 in all). 2 stores in High don't carry it.");
    expect(reachText(all(1, ["A"]), { all: 5 }, false, null)).toBe("5 to 1 store. 1 store doesn't carry it.");
  });
  it("by volume lists each group, leaves a zero group out of the count and the skips", () => {
    expect(reachText(volumes, { h: 12, l: 4, none: 0 }, true, null)).toBe("High: 12 × 3 stores · Low: 4 × 1 store · 40 in all. 1 store doesn't carry it.");
    expect(reachText(volumes, { l: 4 }, true, null)).toBe("Low: 4 × 1 store · 4 in all.");
  });
  it("says so when nothing is sent or nobody carries it", () => {
    expect(reachText(all(3), {}, false, null)).toBe("Enter a number to send.");
    expect(reachText(all(0, ["A"]), { all: 2 }, false, "West")).toBe("No store in West carries it. Assign it to them first.");
  });
  it("scopeOf names a group target only", () => {
    expect([scopeOf("store", "X"), scopeOf("all", "All stores"), scopeOf("volume", "High")]).toEqual([null, null, "High"]);
  });
});

describe("sentText", () => {
  it("reads the result", () => {
    const r = { reached: 6, skipped: 2, skippedNames: ["Northgate", "Elm St"], units: 72, replayed: false };
    expect(sentText(r, 12, "High")).toBe("Sent 12 to each of 6 stores (72 in all). 2 stores in High don't carry it: Northgate, Elm St. Assign it to them first.");
    expect(sentText({ ...r, skipped: 0, skippedNames: [] }, null, null)).toBe("Sent 72 to 6 stores.");
    expect(sentText({ ...r, replayed: true }, 12, null)).toBe("That send had already gone through: 72 to 6 stores.");
  });
});

describe("sentRowText", () => {
  it("same and by volume", () => {
    expect(sentRowText({ quantityPerStore: 12, storesReached: 6, storesSkipped: 0, units: 72 })).toBe("12 each to 6 stores · 72 in all");
    expect(sentRowText({ quantityPerStore: null, storesReached: 9, storesSkipped: 2, units: 76 })).toBe("76 to 9 stores · 2 stores didn't carry it");
  });
});

describe("stockTotalsText", () => {
  it("leaves out the missing-log part when every store sent", () => {
    expect(stockTotalsText({ onHand: 214, sold: 61, stores: 9, withoutLastWeek: 2 })).toBe("214 on hand · 61 sold last week · 9 stores · 2 without last week's log");
    expect(stockTotalsText({ onHand: 3, sold: 0, stores: 1, withoutLastWeek: 0 })).toBe("3 on hand · 0 sold last week · 1 store");
  });
});
