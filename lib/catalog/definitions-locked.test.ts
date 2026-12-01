import { describe, expect, it } from "vitest";

import { definitionsLocked, isCompanyStore } from "./definitions-locked";

const stores = [
  { id: "own", name: "Own", companyId: null, companyName: null, regionName: null },
  { id: "co", name: "Co", companyId: "c1", companyName: "Acme", regionName: null },
];
const company = (id: string, switches: string[]) => ({ id, name: "Acme", role: "corporate_admin" as const, regionId: null, regionName: null, switches }) as never;

describe("definitionsLocked", () => {
  it("is never locked in a standalone store", () => {
    expect(definitionsLocked({ stores, activeStoreId: "own", company: null })).toBe(false);
    expect(isCompanyStore({ stores, activeStoreId: "own" })).toBe(false);
  });

  it("is locked in a company store without company.catalog of that company", () => {
    expect(isCompanyStore({ stores, activeStoreId: "co" })).toBe(true);
    expect(definitionsLocked({ stores, activeStoreId: "co", company: null })).toBe(true);
    expect(definitionsLocked({ stores, activeStoreId: "co", company: company("c1", ["company.assign"]) })).toBe(true);
    expect(definitionsLocked({ stores, activeStoreId: "co", company: company("other", ["company.catalog"]) })).toBe(true);
  });

  it("is open to a company.catalog holder of the store's company", () => {
    expect(definitionsLocked({ stores, activeStoreId: "co", company: company("c1", ["company.catalog"]) })).toBe(false);
  });
});
