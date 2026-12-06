// Who may import into a company catalog (0.8.6 spec §8): company.catalog only, the catalog from the guard.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCompanyForAction: vi.fn(),
  importProducts: vi.fn(async () => ({ status: "saved", imported: 2, skipped: [] })),
  importSetup: vi.fn(async () => ({ status: "ok", categories: [], existing: { styles: [], nameColors: [] } })),
}));
vi.mock("@/lib/auth", () => ({ limiter: { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: vi.fn(), requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/db/with-catalog", () => ({ catalogIdForCompany: async (id: string) => `catalog-of-${id}` }));
vi.mock("@/lib/import/write", () => ({ importProducts: mocks.importProducts, importSetup: mocks.importSetup }));

import { limiter } from "@/lib/auth";

import { importProductsAction, importSetupAction } from "./actions";

const row = { row: 2, name: "Tee", styleNumber: "", brand: "", category: "Tops", color: "Navy", price: "" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCompanyForAction.mockResolvedValue({ status: "ok", person: { user: { id: "u-co" }, company: { id: "co-1" } } });
});

describe("company importProductsAction", () => {
  it("asks for company.catalog and is refused without it (a regional manager has company.assign only)", async () => {
    mocks.requireCompanyForAction.mockResolvedValue({ status: "forbidden" });
    expect(await importProductsAction([row])).toEqual({ status: "forbidden" });
    expect(await importSetupAction()).toEqual({ status: "forbidden" });
    expect(mocks.requireCompanyForAction).toHaveBeenCalledWith("company.catalog");
    expect(mocks.importProducts).not.toHaveBeenCalled();
  });
  it("writes to the guard's company catalog as a company target", async () => {
    expect(await importProductsAction([row])).toMatchObject({ status: "saved", imported: 2 });
    expect(mocks.importProducts).toHaveBeenCalledWith({ kind: "company", catalogId: "catalog-of-co-1" }, [row]);
  });
  it("counts one import an hour per person (10) and refuses past it without writing", async () => {
    await importProductsAction([row]);
    expect(limiter.limit).toHaveBeenCalledWith("import:u-co", expect.objectContaining({ max: 10, windowSec: 3600 }));
    vi.mocked(limiter.limit).mockResolvedValueOnce({ ok: false, retryAfterMs: 1000 });
    mocks.importProducts.mockClear();
    expect(await importProductsAction([row])).toMatchObject({ status: "invalid", message: expect.stringContaining("imported a lot") });
    expect(mocks.importProducts).not.toHaveBeenCalled();
  });
  it("refuses an unreadable payload without writing", async () => {
    expect(await importProductsAction({ rows: [row] })).toMatchObject({ status: "invalid" });
    expect(mocks.importProducts).not.toHaveBeenCalled();
  });
});
