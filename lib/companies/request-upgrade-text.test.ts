import { describe, expect, it } from "vitest";

import { upgradeBlockText, upgradeIntro, upgradeTitle } from "./request-upgrade-text";

describe("upgrade request words", () => {
  it("titles and introduces the page for the store", () => {
    expect(upgradeTitle("Downtown")).toBe("Make Downtown a company");
    expect(upgradeIntro("Downtown")).toBe("Downtown becomes your company's first store. Everyone keeps their role. Your custom roles become company-wide roles. Products become the company catalog: only you and corporate admins will edit product details.");
  });

  it("names the people elsewhere, up to three, and counts the rest", () => {
    expect(upgradeBlockText({ reason: "member-elsewhere", names: ["Sam Lee", "Jo Park"], more: 0 })).toBe("2 people in this store belong to another company: Sam Lee, Jo Park. Remove them first.");
    expect(upgradeBlockText({ reason: "member-elsewhere", names: ["Sam Lee"], more: 0 })).toBe("1 person in this store belongs to another company: Sam Lee. Remove them first.");
    expect(upgradeBlockText({ reason: "member-elsewhere", names: ["A", "B", "C"], more: 2 })).toBe("5 people in this store belong to another company: A, B, C and 2 more. Remove them first.");
  });

  it("says the other refusals", () => {
    expect(upgradeBlockText({ reason: "owner" })).toBe("You already own a company.");
    expect(upgradeBlockText({ reason: "not-top" })).toMatch(/Store Manager/);
    expect(upgradeBlockText({ reason: "paused" })).toMatch(/paused/);
    expect(upgradeBlockText({ reason: "two-factor" })).toMatch(/two-step/);
    expect(upgradeBlockText({ reason: "store-gone" })).toMatch(/standalone store/);
  });
});
