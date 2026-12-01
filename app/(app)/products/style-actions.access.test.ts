// Who may use the style, colorway and size actions (0.7.4 spec §12.2): products.edit AND the store's editable
// catalog (a standalone store's own, or the company's for a company.catalog holder). Store staff of a company
// store are refused and write nothing. The writes are stood in for, so "writes nothing" is a mock never called.

import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const writes = vi.hoisted(() => ({
  createStyle: vi.fn(async () => ({ status: "saved", styleId: "style-1" })),
  addToStyle: vi.fn(async () => ({ status: "saved" })),
  removeFromStyle: vi.fn(async () => ({ status: "saved" })),
  renameStyle: vi.fn(async () => ({ status: "saved" })),
  setStyleNumber: vi.fn(async () => ({ status: "saved" })),
  reorderColorways: vi.fn(async () => ({ status: "saved" })),
  addColorway: vi.fn(async () => ({ status: "saved", id: "new-id", styleId: "style-1" })),
  addSizes: vi.fn(async () => ({ status: "saved", ids: ["size-1"] })),
  renameSize: vi.fn(async () => ({ status: "saved" })),
  setSizeSku: vi.fn(async () => ({ status: "saved" })),
  reorderSizes: vi.fn(async () => ({ status: "saved" })),
  deleteSize: vi.fn(async () => ({ status: "saved" })),
  carryProduct: vi.fn(async () => ({ status: "carried" })),
  colorwayPrefill: vi.fn(async () => ({ name: "Linen pant" })),
  editableCatalogId: vi.fn<(store: string, company: unknown) => Promise<string | null>>(async () => "catalog_a"),
  companyOfStoreCatalog: vi.fn<(store: string) => Promise<string | null>>(async () => null),
}));
vi.mock("@/lib/current-member");
vi.mock("@/lib/catalog/owner", () => ({ editableCatalogId: writes.editableCatalogId }));
vi.mock("@/lib/catalog/store-kind", () => ({ companyOfStoreCatalog: writes.companyOfStoreCatalog }));
vi.mock("@/lib/products/styles", () => ({
  createStyle: writes.createStyle,
  addToStyle: writes.addToStyle,
  removeFromStyle: writes.removeFromStyle,
  renameStyle: writes.renameStyle,
  setStyleNumber: writes.setStyleNumber,
  reorderColorways: writes.reorderColorways,
  addColorway: writes.addColorway,
}));
vi.mock("@/lib/products/styles-read", () => ({ colorwayPrefill: writes.colorwayPrefill }));
vi.mock("@/lib/products/sizes", () => ({
  addSizes: writes.addSizes,
  renameSize: writes.renameSize,
  setSizeSku: writes.setSizeSku,
  reorderSizes: writes.reorderSizes,
  deleteSize: writes.deleteSize,
}));
vi.mock("@/lib/products/carry", () => ({ carryProduct: writes.carryProduct }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { addSizesAction, deleteSizeAction, renameSizeAction, reorderSizesAction, setSizeSkuAction } from "./size-actions";
import {
  addColorwayAction,
  addToStyleAction,
  colorwayPrefillAction,
  createStyleAction,
  removeFromStyleAction,
  renameStyleAction,
  reorderColorwaysAction,
  setStyleNumberAction,
} from "./style-actions";

let who = memberWith("store_a", ["view"]);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", ["view", ...switches]);
};
beforeEach(() => {
  vi.clearAllMocks();
  writes.editableCatalogId.mockResolvedValue("catalog_a");
  writes.companyOfStoreCatalog.mockResolvedValue(null);
  as();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const id = randomUUID();
const other = randomUUID();
const product = { name: "Linen pant", styleNumber: null, categoryId: id, color: "Sand", sizeRange: null, status: "in_stock", overrides: { side_hung: null, face_out: null, folded: null } };

/** Every action with arguments that would succeed for an owner. */
const calls: Record<string, () => Promise<{ status: string }>> = {
  createStyle: () => createStyleAction(id),
  addToStyle: () => addToStyleAction(id, other),
  removeFromStyle: () => removeFromStyleAction(id),
  renameStyle: () => renameStyleAction(id, 1, "Linen pant"),
  setStyleNumber: () => setStyleNumberAction(id, 1, "4471"),
  reorderColorways: () => reorderColorwaysAction(id, [id, other]),
  colorwayPrefill: () => colorwayPrefillAction(id),
  addColorway: () => addColorwayAction(id, product),
  addSizes: () => addSizesAction(id, [{ label: "30", sku: null }]),
  renameSize: () => renameSizeAction(id, "32"),
  setSizeSku: () => setSizeSkuAction(id, "SKU-1"),
  reorderSizes: () => reorderSizesAction(id, [id, other]),
  deleteSize: () => deleteSizeAction(id),
};
const noWrites = () => {
  for (const [name, fn] of Object.entries(writes)) expect(fn, name).not.toHaveBeenCalled();
};

describe("style and size actions", () => {
  it.each(Object.keys(calls))("%s is refused without products.edit, and writes nothing", async (name) => {
    expect(await calls[name]()).toEqual({ status: "forbidden" });
    noWrites();
  });

  it.each(Object.keys(calls))("%s is refused for store staff of a company store (no editable catalog), and writes nothing", async (name) => {
    as("products.edit");
    writes.editableCatalogId.mockResolvedValue(null);
    expect(await calls[name]()).toEqual({ status: "forbidden" });
    for (const [key, fn] of Object.entries(writes)) if (key !== "editableCatalogId") expect(fn, key).not.toHaveBeenCalled();
  });

  it.each(Object.keys(calls))("%s goes through for the catalog owner", async (name) => {
    as("products.edit");
    expect(await calls[name]()).toMatchObject({ status: "saved" });
  });

  it("writes into the catalog the session's store resolved, from the store id and company, never the request", async () => {
    as("products.edit");
    writes.editableCatalogId.mockResolvedValue("catalog_company");
    await createStyleAction(id);
    expect(writes.editableCatalogId).toHaveBeenCalledWith("store_a", null);
    expect(writes.createStyle).toHaveBeenCalledWith("catalog_company", id);
  });

  it("rejects bad ids and input before any write", async () => {
    as("products.edit");
    expect(await createStyleAction("nope")).toEqual({ status: "not-found" });
    expect(await addToStyleAction(id, "nope")).toEqual({ status: "not-found" });
    expect(await renameStyleAction(id, 0, "x")).toMatchObject({ status: "invalid", field: "name" });
    expect(await renameStyleAction(id, 1, "   ")).toMatchObject({ status: "invalid", field: "name" });
    expect(await setStyleNumberAction(id, 1, "x".repeat(41))).toMatchObject({ status: "invalid", field: "styleNumber" });
    expect(await reorderColorwaysAction(id, [])).toEqual({ status: "not-found" });
    expect(await addColorwayAction(id, { ...product, color: "" })).toMatchObject({ status: "invalid", field: "color" });
    expect(await addSizesAction(id, [])).toMatchObject({ status: "invalid" });
    expect(await addSizesAction(id, [{ label: "x".repeat(21), sku: null }])).toMatchObject({ status: "invalid" });
    expect(await deleteSizeAction("nope")).toEqual({ status: "not-found" });
    noWrites_exceptGuard();
  });

  it("turns the writes' refusals into messages beside the field", async () => {
    as("products.edit");
    writes.addToStyle.mockResolvedValueOnce({ status: "style-category" } as never);
    expect(await addToStyleAction(id, other)).toMatchObject({ status: "invalid", field: "categoryId" });
    writes.setStyleNumber.mockResolvedValueOnce({ status: "duplicate", field: "styleNumber" } as never);
    expect(await setStyleNumberAction(id, 1, "4471")).toMatchObject({ status: "invalid", field: "styleNumber" });
    writes.deleteSize.mockResolvedValueOnce({ status: "has-stock", message: "This size has stock history." } as never);
    expect(await deleteSizeAction(id)).toEqual({ status: "invalid", field: "size", message: "This size has stock history." });
    writes.renameStyle.mockResolvedValueOnce({ status: "conflict" } as never);
    expect(await renameStyleAction(id, 1, "Linen pant")).toEqual({ status: "conflict" });
  });

  it("carries the new colorway in a standalone store, and leaves a company store's to its own choice", async () => {
    as("products.edit");
    await addColorwayAction(id, product);
    expect(writes.carryProduct).toHaveBeenCalledWith("store_a", "new-id");
    writes.carryProduct.mockClear();
    writes.companyOfStoreCatalog.mockResolvedValue("Acme Co");
    await addColorwayAction(id, product);
    expect(writes.carryProduct).not.toHaveBeenCalled();
  });
});

function noWrites_exceptGuard() {
  for (const [key, fn] of Object.entries(writes)) if (key !== "editableCatalogId") expect(fn, key).not.toHaveBeenCalled();
}
