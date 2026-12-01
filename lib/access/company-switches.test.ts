import { describe, expect, it } from "vitest";

import { COMPANY_SWITCHES, COMPANY_SWITCH_TEXT, cleanCompanySwitches, companySummaryLines, isCompanySwitch } from "./company-switches";

describe("company switches", () => {
  it("are the seven in the spec, in list order", () => {
    expect(COMPANY_SWITCHES).toEqual(["company.settings", "company.structure", "company.people", "company.roles", "company.catalog", "company.assign", "company.stock"]);
  });

  it("each has a label and a sentence that starts with a capital and has no full stop", () => {
    for (const s of COMPANY_SWITCHES) {
      expect(COMPANY_SWITCH_TEXT[s].label.length).toBeGreaterThan(0);
      expect(COMPANY_SWITCH_TEXT[s].can).toMatch(/^[A-Z]/);
      expect(COMPANY_SWITCH_TEXT[s].can).not.toMatch(/\.$/);
    }
  });

  it("company.roles reads as Company-wide roles (spec 0.7.1d, 3.1)", () => {
    expect(COMPANY_SWITCH_TEXT["company.roles"]).toEqual({ label: "Company-wide roles", can: "Add, change and delete roles every store of the company shares" });
  });

  it("the catalog switches read as in spec 0.7.3 section 3", () => {
    expect(COMPANY_SWITCH_TEXT["company.catalog"]).toEqual({ label: "Edit the catalog", can: "Add, change and delete products, categories and images for every store" });
    expect(COMPANY_SWITCH_TEXT["company.assign"]).toEqual({ label: "Assign products", can: "Choose which stores carry each product" });
    expect(companySummaryLines(["company.assign"], true)).toEqual(["Choose which stores in your region carry each product"]);
    expect(companySummaryLines(["company.assign"])).toEqual(["Choose which stores carry each product"]);
  });

  it("company.stock reads as Send stock, and a regional manager's line stops at their region (0.7.4 spec 6)", () => {
    expect(COMPANY_SWITCH_TEXT["company.stock"]).toEqual({ label: "Send stock", can: "Send stock to stores and see every store's stock, sales and weekly logs" });
    expect(companySummaryLines(["company.stock"])).toEqual(["Send stock to stores and see every store's stock, sales and weekly logs"]);
    expect(companySummaryLines(["company.stock"], true)).toEqual(["Send stock to stores in your region and see their stock"]);
  });

  it("isCompanySwitch accepts only listed names (a store switch is not one)", () => {
    expect(isCompanySwitch("company.people")).toBe(true);
    expect(isCompanySwitch("people.manage")).toBe(false);
    expect(isCompanySwitch(7)).toBe(false);
  });

  it("cleanCompanySwitches drops unknown values, keeps list order, adds nothing", () => {
    expect([...cleanCompanySwitches(["company.people", "bogus", "products.edit", "company.settings"])]).toEqual(["company.settings", "company.people"]);
    expect(cleanCompanySwitches("company.people").size).toBe(0);
    expect(cleanCompanySwitches(null).size).toBe(0);
  });

  it("summary lines follow list order", () => {
    expect(companySummaryLines(["company.people", "company.settings"])).toEqual([
      COMPANY_SWITCH_TEXT["company.settings"].can,
      COMPANY_SWITCH_TEXT["company.people"].can,
    ]);
  });
});
