// /company/catalog's edits (0.7.3 spec §3): each is refused without `company.catalog` and writes nothing; with it,
// the write goes to the catalog the company guard names, never one from the request. The writes are stood in for,
// so "writes nothing" is a mock that was never called.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireCompanyForAction: vi.fn(),
  createCatalogProduct: vi.fn(async () => ({ status: "saved", id: "new-id" })),
  updateCatalogProduct: vi.fn(async () => ({ status: "saved" })),
  createCatalogCategory: vi.fn(async () => ({ status: "saved", id: "cat-1" })),
  updateCatalogCategory: vi.fn(async () => ({ status: "saved" })),
  setCatalogProductImage: vi.fn(async () => ({ status: "saved", previous: null })),
  deleteCatalogProduct: vi.fn(async () => ({ status: "placed", stores: 3, message: "Placed in 3 stores. Stores must stop carrying it first, or use Force delete." })),
  deleteCatalogCategory: vi.fn(async () => ({ status: "saved", imagePaths: [] })),
  forceDeleteReach: vi.fn(async () => ({ stores: 3, planograms: 5, locations: 2, name: "Tee" })),
  forceDeleteCatalogProduct: vi.fn(async () => ({ status: "name-mismatch", message: "That is not the product's name. Type it exactly to force delete." })),
  putImage: vi.fn(async () => {}),
}));
vi.mock("@/lib/companies/guard", () => ({ requireCompanyPerson: vi.fn(), requireCompanyForAction: mocks.requireCompanyForAction }));
vi.mock("@/lib/db/with-catalog", () => ({ catalogIdForCompany: async (companyId: string) => `catalog-of-${companyId}` }));
vi.mock("@/lib/catalog/write", () => ({
  createCatalogProduct: mocks.createCatalogProduct,
  updateCatalogProduct: mocks.updateCatalogProduct,
  createCatalogCategory: mocks.createCatalogCategory,
  updateCatalogCategory: mocks.updateCatalogCategory,
  setCatalogProductImage: mocks.setCatalogProductImage,
}));
vi.mock("@/lib/catalog/delete", () => ({
  deleteCatalogProduct: mocks.deleteCatalogProduct,
  deleteCatalogCategory: mocks.deleteCatalogCategory,
  forceDeleteReach: mocks.forceDeleteReach,
  forceDeleteCatalogProduct: mocks.forceDeleteCatalogProduct,
}));
vi.mock("@/lib/catalog/queries", () => ({ catalogCategories: async () => [{ id: "cat-1", name: "Pants" }] }));
vi.mock("@/lib/products/images", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/products/images")>()),
  putImage: mocks.putImage,
  deleteImagesQuietly: vi.fn(async () => {}),
}));

import {
  addCatalogCategory,
  forceDeleteCatalogPreview,
  forceRemoveCatalogProduct,
  removeCatalogCategory,
  removeCatalogProduct,
  saveCatalogCategory,
  saveCatalogProduct,
  uploadCatalogProductImage,
} from "./edit-actions";

const ID = "6f1b8f9e-3f0e-4c57-9a4d-2f6a0a5c1b11";
const CATEGORY = "0b6cbd9c-1f2e-4f3a-8d7e-5b8a1c2d3e4f";
const PRODUCT = { name: "Tee", styleNumber: "T-1", brand: "", categoryId: CATEGORY, color: "Black", sizeRange: null, status: "in_stock", swatch: null, texture: "solid", overrides: { side_hung: null, face_out: null, folded: null } };
const CATEGORY_INPUT = { name: "Pants", sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2, sizeRange: "" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const imageForm = () => {
  const form = new FormData();
  form.set("image", new File([PNG], "image.png", { type: "image/png" }));
  return form;
};

function as(...switches: string[]) {
  const person = { user: { id: "u1", name: "Ana" }, company: { id: "c1", role: "corporate_admin", switches } };
  mocks.requireCompanyForAction.mockImplementation(async (wanted: string) => (switches.includes(wanted) ? { status: "ok", person } : { status: "forbidden" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  as("company.catalog");
});

describe("without company.catalog", () => {
  beforeEach(() => as("company.assign"));

  it("refuses every edit and writes nothing", async () => {
    expect(await saveCatalogProduct(null, null, PRODUCT)).toEqual({ status: "forbidden" });
    expect(await saveCatalogProduct(ID, 1, PRODUCT)).toEqual({ status: "forbidden" });
    expect(await removeCatalogProduct(ID, 1)).toEqual({ status: "forbidden" });
    expect(await forceDeleteCatalogPreview(ID)).toEqual({ status: "forbidden" });
    expect(await forceRemoveCatalogProduct(ID, 1, "Tee")).toEqual({ status: "forbidden" });
    expect(await uploadCatalogProductImage(ID, imageForm())).toEqual({ status: "forbidden" });
    expect(await addCatalogCategory("Pants")).toEqual({ status: "forbidden" });
    expect(await saveCatalogCategory(null, null, CATEGORY_INPUT)).toEqual({ status: "forbidden" });
    expect(await removeCatalogCategory(ID, 1, 0)).toEqual({ status: "forbidden" });
    for (const write of [mocks.createCatalogProduct, mocks.updateCatalogProduct, mocks.createCatalogCategory, mocks.updateCatalogCategory, mocks.setCatalogProductImage, mocks.deleteCatalogProduct, mocks.deleteCatalogCategory, mocks.forceDeleteCatalogProduct, mocks.putImage]) {
      expect(write).not.toHaveBeenCalled();
    }
  });
});

describe("with company.catalog", () => {
  it("creates and updates in the company's own catalog", async () => {
    expect(await saveCatalogProduct(null, null, PRODUCT)).toEqual({ status: "saved", id: "new-id" });
    expect(mocks.createCatalogProduct).toHaveBeenCalledWith("catalog-of-c1", expect.objectContaining({ name: "Tee" }));
    expect(await saveCatalogProduct(ID, 2, PRODUCT)).toEqual({ status: "saved", id: ID });
    expect(mocks.updateCatalogProduct).toHaveBeenCalledWith("catalog-of-c1", ID, 2, expect.anything());
  });

  it("carries the typed price to the write as cents", async () => {
    await saveCatalogProduct(null, null, { ...PRODUCT, price: "48.50" });
    expect(mocks.createCatalogProduct).toHaveBeenCalledWith("catalog-of-c1", expect.objectContaining({ priceCents: 4850 }));
    expect(await saveCatalogProduct(null, null, { ...PRODUCT, price: "x" })).toMatchObject({ status: "invalid", errors: { price: expect.any(String) } });
  });

  it("turns an id without its version (or the reverse) into an invalid save, not a create", async () => {
    expect(await saveCatalogProduct(ID, null, PRODUCT)).toMatchObject({ status: "invalid" });
    expect(mocks.createCatalogProduct).not.toHaveBeenCalled();
  });

  it("delete says where it is placed instead of deleting", async () => {
    expect(await removeCatalogProduct(ID, 1)).toEqual({ status: "placed", message: "Placed in 3 stores. Stores must stop carrying it first, or use Force delete." });
  });

  it("force delete previews the reach and passes the typed name and the company's event actor on", async () => {
    expect(await forceDeleteCatalogPreview(ID)).toEqual({ status: "ok", stores: 3, planograms: 5, locations: 2 });
    expect(await forceRemoveCatalogProduct(ID, 1, "tea")).toMatchObject({ status: "name-mismatch" });
    expect(mocks.forceDeleteCatalogProduct).toHaveBeenCalledWith({ companyId: "c1", catalogId: "catalog-of-c1", actor: { userId: "u1", name: "Ana" } }, ID, 1, "tea");
  });

  it("stores an image under the catalog's own prefix", async () => {
    const result = await uploadCatalogProductImage(ID, imageForm());
    expect(result).toMatchObject({ status: "saved" });
    expect(mocks.putImage).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^catalogs/catalog-of-c1/products/${ID}-`)), expect.anything(), "image/png");
    expect(mocks.setCatalogProductImage).toHaveBeenCalledWith("catalog-of-c1", ID, expect.stringMatching(/^catalogs\/catalog-of-c1\//));
  });

  it("adds, saves and deletes categories in the company's catalog", async () => {
    expect(await addCatalogCategory("Pants")).toMatchObject({ status: "saved", category: { id: "cat-1" } });
    expect(await saveCatalogCategory(CATEGORY, 1, CATEGORY_INPUT)).toEqual({ status: "saved" });
    expect(mocks.updateCatalogCategory).toHaveBeenCalledWith("catalog-of-c1", CATEGORY, 1, expect.anything());
    expect(await removeCatalogCategory(CATEGORY, 1, 0)).toEqual({ status: "saved" });
    expect(mocks.deleteCatalogCategory).toHaveBeenCalledWith("catalog-of-c1", CATEGORY, 1, 0);
  });
});
