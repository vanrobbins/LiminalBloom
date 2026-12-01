// Assign all shown has a cap (0.7.3 spec §4.2): a filter that matches more than 500 products assigns none and says
// why. The real assignProduct runs here; it refuses on the count before it reads anything.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireCompanyForAction: vi.fn(), searchCatalogIds: vi.fn() }));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: vi.fn(), requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/db/with-catalog", () => ({ catalogIdForCompany: async () => "catalog-1" }));
vi.mock("@/lib/catalog/queries", () => ({ searchCatalog: vi.fn(), searchCatalogIds: mocks.searchCatalogIds }));

import { ASSIGN_MAX, assignTooManyText } from "@/lib/catalog/assign";

import { assignFilteredAction } from "./actions";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCompanyForAction.mockResolvedValue({ status: "ok", person: { user: { id: "u1", name: "Ana" }, company: { id: "c1", role: "owner", switches: ["company.assign"] } } });
});

describe("assignFilteredAction cap", () => {
  it("refuses more than the cap with the message, assigning nothing", async () => {
    mocks.searchCatalogIds.mockResolvedValue(ids(ASSIGN_MAX + 1));
    expect(await assignFilteredAction({}, { kind: "all" })).toEqual({ status: "too-many", max: ASSIGN_MAX, message: assignTooManyText });
  });
});
