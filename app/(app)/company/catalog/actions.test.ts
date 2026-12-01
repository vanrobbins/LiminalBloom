// /company/catalog's reads and assignments (0.7.3 spec §3, §4.2): any company person reads, `company.assign` assigns,
// a regional manager acts as the "region" scope (their region is read where the assignment is checked), the catalog
// comes from the company guard, and the bulk assign reads its ids from the filter, one past the cap.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCompanyPerson: vi.fn(),
  requireCompanyForAction: vi.fn(),
  assignProduct: vi.fn(async () => ({ status: "assigned", assigned: 1 })),
  unassignProduct: vi.fn(async () => ({ status: "unassigned", removed: 1, stillCarried: 2, message: "Still carried in 2 stores where it's placed or has stock." })),
  assignmentsFor: vi.fn(async () => [{ kind: "region", regionId: "r1", regionName: "North", createdAt: new Date() }]),
  searchCatalog: vi.fn(async () => ({ results: [], total: 0, storeCount: 4 })),
  searchCatalogIds: vi.fn(async () => ["a", "b"]),
  styleProductIds: vi.fn(async () => ["c1", "c2", "c3"]),
}));
vi.mock("@/lib/products/styles-read", () => ({ styleProductIds: mocks.styleProductIds }));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: mocks.requireCompanyPerson, requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/db/with-catalog", () => ({ catalogIdForCompany: async (companyId: string) => `catalog-of-${companyId}` }));
vi.mock("@/lib/catalog/assign", async (original) => ({
  ...(await original<typeof import("@/lib/catalog/assign")>()),
  assignProduct: mocks.assignProduct,
  unassignProduct: mocks.unassignProduct,
  assignmentsFor: mocks.assignmentsFor,
}));
vi.mock("@/lib/catalog/queries", () => ({ searchCatalog: mocks.searchCatalog, searchCatalogIds: mocks.searchCatalogIds }));

import { ASSIGN_MAX } from "@/lib/catalog/assign";

import { assignFilteredAction, assignProductsAction, assignStyleAction, unassignProductAction } from "./actions";
import { assignmentsOfAction, searchCatalogAction } from "./read-actions";

const P1 = "6f1b8f9e-3f0e-4c57-9a4d-2f6a0a5c1b11";
const REGION = "0b6cbd9c-1f2e-4f3a-8d7e-5b8a1c2d3e4f";
const person = (role: string, switches: string[], regionId: string | null = null) => ({ user: { id: "u1", name: "Ana" }, company: { id: "c1", role, regionId, regionName: regionId ? "North" : null, switches } });

function as(role: string, switches: string[], regionId: string | null = null) {
  const p = person(role, switches, regionId);
  mocks.requireCompanyPerson.mockResolvedValue(p);
  mocks.requireCompanyForAction.mockImplementation(async (wanted: string) => (switches.includes(wanted) ? { status: "ok", person: p } : { status: "forbidden" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  as("owner", ["company.assign"]);
});

describe("reads", () => {
  it("searches the company's own catalog, with no region for the owner", async () => {
    expect(await searchCatalogAction({ q: "tee" })).toMatchObject({ storeCount: 4 });
    expect(mocks.searchCatalog).toHaveBeenCalledWith("catalog-of-c1", expect.objectContaining({ q: "tee" }), null);
  });

  it("scopes a regional manager's counts to their region, and to no store when they have none", async () => {
    as("regional_manager", [], REGION);
    await searchCatalogAction({});
    expect(mocks.searchCatalog).toHaveBeenLastCalledWith("catalog-of-c1", expect.anything(), REGION);
    as("regional_manager", []);
    await searchCatalogAction({});
    expect(mocks.searchCatalog).toHaveBeenLastCalledWith("catalog-of-c1", expect.anything(), "");
  });

  it("answers null to input that does not parse, and lists a product's assignments for a reader with no switches", async () => {
    as("regional_manager", [], REGION);
    expect(await searchCatalogAction({ offset: -5 })).toBeNull();
    expect(await assignmentsOfAction(P1)).toEqual({ status: "ok", rows: [{ kind: "region", regionId: "r1", regionName: "North" }] });
    expect(await assignmentsOfAction("nope")).toEqual({ status: "not-found" });
  });
});

describe("assign", () => {
  it("is refused without company.assign and touches nothing", async () => {
    as("corporate_admin", ["company.catalog"]);
    expect(await assignProductsAction([P1], { kind: "all" })).toEqual({ status: "forbidden" });
    expect(await assignFilteredAction({}, { kind: "all" })).toEqual({ status: "forbidden" });
    expect(await unassignProductAction(P1, { kind: "all" })).toEqual({ status: "forbidden" });
    expect(mocks.assignProduct).not.toHaveBeenCalled();
    expect(mocks.unassignProduct).not.toHaveBeenCalled();
  });

  it("acts as scope 'all' for the owner and the catalog the guard gave", async () => {
    await assignProductsAction([P1], { kind: "region", regionId: REGION });
    expect(mocks.assignProduct).toHaveBeenCalledWith("catalog-of-c1", { userId: "u1", companyId: "c1", scope: "all" }, [P1], { kind: "region", regionId: REGION });
  });

  it("acts as scope 'region' for a regional manager, so the library can refuse 'all' and other regions", async () => {
    as("regional_manager", ["company.assign"], REGION);
    await assignProductsAction([P1], { kind: "all" });
    expect(mocks.assignProduct).toHaveBeenCalledWith("catalog-of-c1", { userId: "u1", companyId: "c1", scope: "region" }, [P1], { kind: "all" });
  });

  it("rejects a malformed group or id before any write", async () => {
    expect(await assignProductsAction([P1], { kind: "region", regionId: "not-a-uuid" })).toEqual({ status: "not-found" });
    expect(await assignProductsAction(["x"], { kind: "all" })).toEqual({ status: "not-found" });
    expect(await assignProductsAction([P1], { kind: "everything" })).toEqual({ status: "not-found" });
    expect(mocks.assignProduct).not.toHaveBeenCalled();
  });

  it("assigns a whole style: its colorways, one assignment each, through the same fan-out", async () => {
    expect(await assignStyleAction(P1, { kind: "all" })).toEqual({ status: "assigned", assigned: 1 });
    expect(mocks.styleProductIds).toHaveBeenCalledWith("catalog-of-c1", P1);
    expect(mocks.assignProduct).toHaveBeenCalledWith("catalog-of-c1", { userId: "u1", companyId: "c1", scope: "all" }, ["c1", "c2", "c3"], { kind: "all" });
  });

  it("refuses a style without company.assign, and finds nothing for a bad id or an empty style", async () => {
    mocks.styleProductIds.mockResolvedValueOnce([]);
    expect(await assignStyleAction(P1, { kind: "all" })).toEqual({ status: "not-found" });
    expect(await assignStyleAction("x", { kind: "all" })).toEqual({ status: "not-found" });
    expect(mocks.assignProduct).not.toHaveBeenCalled();
    as("corporate_admin", ["company.catalog"]);
    expect(await assignStyleAction(P1, { kind: "all" })).toEqual({ status: "forbidden" });
    expect(mocks.assignProduct).not.toHaveBeenCalled();
  });

  it("bulk assign reads the ids from the filter, one past the cap, and sends them on", async () => {
    await assignFilteredAction({ q: "tee", brands: ["Nike"] }, { kind: "all" });
    expect(mocks.searchCatalogIds).toHaveBeenCalledWith("catalog-of-c1", expect.objectContaining({ q: "tee", brands: ["Nike"] }), ASSIGN_MAX + 1);
    expect(mocks.assignProduct).toHaveBeenCalledWith("catalog-of-c1", expect.anything(), ["a", "b"], { kind: "all" });
  });

  it("un-assign returns the report of placed stores", async () => {
    expect(await unassignProductAction(P1, { kind: "all" })).toMatchObject({ status: "unassigned", stillCarried: 2, message: "Still carried in 2 stores where it's placed or has stock." });
  });
});
