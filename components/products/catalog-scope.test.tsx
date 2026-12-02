// 0.7.3 C7: the shared product components work on whichever catalog the provider names. Outside one they are the
// store's (images with no flag, the store's actions); inside the company's, images carry `&company=1`, the form has no
// store Status, and saving, force deleting and going back use the company's actions and /company/catalog.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ saveProduct: vi.fn(), uploadProductImage: vi.fn(), removeProduct: vi.fn(), addCategory: vi.fn(), forceDeletePreview: vi.fn(), forceRemoveProduct: vi.fn() }));
const company = vi.hoisted(() => ({
  saveCatalogProduct: vi.fn(), uploadCatalogProductImage: vi.fn(), removeCatalogProduct: vi.fn(), addCatalogCategory: vi.fn(), saveCatalogCategory: vi.fn(),
  removeCatalogCategory: vi.fn(), forceDeleteCatalogPreview: vi.fn(), forceRemoveCatalogProduct: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/products/actions", () => ({ saveProduct: store.saveProduct, removeProduct: store.removeProduct, addCategory: store.addCategory }));
vi.mock("@/app/(app)/products/image-actions", () => ({ uploadProductImage: store.uploadProductImage }));
vi.mock("@/app/(app)/products/catalog-delete-actions", () => ({ forceDeletePreview: store.forceDeletePreview, forceRemoveProduct: store.forceRemoveProduct }));
vi.mock("@/app/(app)/products/categories/actions", () => ({ saveCategory: vi.fn(), removeCategory: vi.fn() }));
vi.mock("@/app/(app)/company/catalog/edit-actions", () => company);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { CatalogScopeProvider } from "@/components/products/catalog-scope";
import { CompanyCatalogScope } from "@/components/catalog/company-scope";
import { ProductForm } from "@/components/products/product-form";
import { ProductImage } from "@/components/products/product-image";
import { ForceDeleteProductButton } from "@/components/products/force-delete-product-button";

const CATEGORY = { id: "c1", name: "Pants", sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2, sizeRange: "", version: 1, productCount: 0 };
const form = <ProductForm categories={[CATEGORY]} member={{ switches: ["products.edit"] }} />;

beforeEach(() => vi.clearAllMocks());

describe("ProductImage", () => {
  const image = <ProductImage productId="p1" name="Tee" categoryName="Tops" imageKey="a.webp" />;

  it("asks the route for the store's image by default", () => {
    render(image);
    expect(screen.getByRole("img", { name: "Tee" })).toHaveAttribute("src", "/api/images/p1?v=a.webp");
  });

  it("asks for the company's image inside the company scope", () => {
    render(<CompanyCatalogScope>{image}</CompanyCatalogScope>);
    expect(screen.getByRole("img", { name: "Tee" })).toHaveAttribute("src", "/api/images/p1?v=a.webp&company=1");
  });

  it("asks the share link's own route under a provider that names an image base", () => {
    render(<CatalogScopeProvider value={{ isCompany: false, base: "/products", imageQuery: "", imageBase: "/s/tok/images/" }}>{image}</CatalogScopeProvider>);
    expect(screen.getByRole("img", { name: "Tee" })).toHaveAttribute("src", "/s/tok/images/p1?v=a.webp");
  });
});

describe("ProductForm", () => {
  it("has the store's Status field and saves through the store's action, back to /products", async () => {
    store.saveProduct.mockResolvedValue({ status: "saved", id: "n1" });
    render(form);
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Name/), "Tee");
    await user.type(screen.getByLabelText(/^Color/), "Black");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(store.saveProduct).toHaveBeenCalled();
    expect(company.saveCatalogProduct).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/products");
  });

  it("in the company scope: no Status, saves through the company's action, back to /company/catalog", async () => {
    company.saveCatalogProduct.mockResolvedValue({ status: "saved", id: "n1" });
    render(<CompanyCatalogScope>{form}</CompanyCatalogScope>);
    expect(screen.queryByLabelText("Status")).toBeNull();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Name/), "Tee");
    await user.type(screen.getByLabelText(/^Color/), "Black");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(company.saveCatalogProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({ name: "Tee", color: "Black" }));
    expect(store.saveProduct).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/company/catalog");
  });
});

describe("ForceDeleteProductButton", () => {
  it("in the company scope previews and deletes through the company's actions, with the reach in the confirm", async () => {
    company.forceDeleteCatalogPreview.mockResolvedValue({ status: "ok", stores: 3, planograms: 5, locations: 2 });
    company.forceRemoveCatalogProduct.mockResolvedValue({ status: "saved" });
    render(
      <CompanyCatalogScope>
        <ForceDeleteProductButton productId="p1" version={4} name="Tee" />
      </CompanyCatalogScope>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Force delete" }));
    expect(await screen.findByText(/Placed in 3 stores: removes it from 5 planograms and 2 locations\./)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Type the product's name to confirm"), "Tee");
    await user.click(screen.getByRole("button", { name: "Force delete product" }));
    expect(company.forceRemoveCatalogProduct).toHaveBeenCalledWith("p1", 4, "Tee");
    expect(store.forceRemoveProduct).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/company/catalog");
  });
});
