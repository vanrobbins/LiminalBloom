// Who may import into a store, and what reaches the write (0.8.6 spec §8). The write is stood in for.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  importProducts: vi.fn(async () => ({ status: "saved", imported: 1, skipped: [] })),
  importSetup: vi.fn(async () => ({ status: "ok", categories: [], existing: { styles: [], nameColors: [] } })),
}));
vi.mock("@/lib/auth", () => ({ limiter: { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/current-member");
vi.mock("@/lib/db/with-catalog", () => ({ catalogIdFor: async () => "catalog_a" }));
vi.mock("@/lib/import/write", () => ({ importProducts: mocks.importProducts, importSetup: mocks.importSetup }));

import { guardFor, memberWith } from "@/lib/access/test-guard";
import { limiter } from "@/lib/auth";
import * as currentMember from "@/lib/current-member";

import { importProductsAction, importSetupAction } from "./actions";

const row = { row: 2, name: "Tee", styleNumber: "", brand: "", category: "Tops", color: "Navy", price: "" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => memberWith("store_a", ["products.edit"])));
});

describe("importProductsAction", () => {
  it("is refused without products.edit and writes nothing", async () => {
    vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => memberWith("store_a", ["view"])));
    expect(await importProductsAction([row])).toEqual({ status: "forbidden" });
    expect(await importSetupAction()).toEqual({ status: "forbidden" });
    expect(mocks.importProducts).not.toHaveBeenCalled();
    expect(mocks.importSetup).not.toHaveBeenCalled();
  });
  it("writes to the session's store and catalog, never ones from the request", async () => {
    await importProductsAction([row]);
    expect(mocks.importProducts).toHaveBeenCalledWith(expect.objectContaining({ kind: "store", catalogId: "catalog_a" }), [row]);
  });
  it("refuses a bad payload, extra keys, and over 2,000 rows without writing", async () => {
    for (const raw of ["x", [], [{ ...row, categoryId: "c" }], Array.from({ length: 2001 }, (_, i) => ({ ...row, row: i + 2 }))]) {
      expect(await importProductsAction(raw)).toMatchObject({ status: "invalid" });
    }
    expect(mocks.importProducts).not.toHaveBeenCalled();
  });
  it("counts one import an hour per person (10) and refuses past it without writing", async () => {
    await importProductsAction([row]);
    expect(limiter.limit).toHaveBeenCalledWith("import:member-123", expect.objectContaining({ max: 10, windowSec: 3600 }));
    vi.mocked(limiter.limit).mockResolvedValueOnce({ ok: false, retryAfterMs: 1000 });
    mocks.importProducts.mockClear();
    expect(await importProductsAction([row])).toMatchObject({ status: "invalid", message: expect.stringContaining("imported a lot") });
    expect(mocks.importProducts).not.toHaveBeenCalled();
  });
  it("tells the person when the catalog cap would be passed", async () => {
    mocks.importProducts.mockResolvedValueOnce({ status: "over-cap", cap: 10000 } as never);
    expect(await importProductsAction([row])).toMatchObject({ status: "invalid", message: expect.stringContaining("10,000") });
  });
  it("passes a company store's refusal on", async () => {
    mocks.importProducts.mockResolvedValueOnce({ status: "set-by-company" } as never);
    expect(await importProductsAction([row])).toEqual({ status: "set-by-company" });
  });
});
