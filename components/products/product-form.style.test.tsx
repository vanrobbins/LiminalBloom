// The product form's style area (0.7.4 spec §12.3): the catalog owner's, so a form given no `style` has none of it;
// Save applies the Style choice after the product itself saves; Add colorway saves through the colorway action.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveProduct: vi.fn(), addCategory: vi.fn(), removeProduct: vi.fn() }));
const styleActions = vi.hoisted(() => ({
  createStyleAction: vi.fn(async () => ({ status: "saved", styleId: "s-new" })),
  addToStyleAction: vi.fn(async () => ({ status: "saved" })),
  removeFromStyleAction: vi.fn(async () => ({ status: "saved" })),
  colorwayPrefillAction: vi.fn(),
  addColorwayAction: vi.fn(),
}));
const sizeActions = vi.hoisted(() => ({ addSizesAction: vi.fn(), renameSizeAction: vi.fn(), setSizeSkuAction: vi.fn(), reorderSizesAction: vi.fn(), deleteSizeAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/products/actions", () => actions);
vi.mock("@/app/(app)/products/style-actions", () => styleActions);
vi.mock("@/app/(app)/products/size-actions", () => sizeActions);
vi.mock("@/app/(app)/products/image-actions", () => ({ uploadProductImage: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { EVERYTHING } from "@/lib/access/test-guard";
import type { CategoryRow } from "@/lib/products/queries";
import type { StyleFormData } from "@/lib/products/style-options";

import { ProductForm } from "./product-form";

const pantsId = "6f1c3b4e-8a43-4b8e-9b5d-4f7c2a1e9d10";
const pants: CategoryRow = { id: pantsId, name: "Pants", sideHungColumns: 1, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 2, foldedRows: 2, sizeRange: "", version: 1, productCount: 0 };
const style: StyleFormData = { options: [{ id: "s1", name: "Linen pant", styleNumber: null, version: 1, colorways: 2, categoryId: pantsId }], currentId: null, sizes: [] };
const product = { id: "p1", name: "Linen pant", styleNumber: null, brand: null, color: "Navy", sizeRange: "", sizeIsOwn: false, swatch: null, texture: "solid" as const, status: "in_stock" as const, statusVersion: 1, version: 1, categoryId: pantsId, categoryName: "Pants", imageKey: null };

beforeEach(() => vi.clearAllMocks());

describe("ProductForm style area", () => {
  it("is absent for anyone who does not own the catalog", () => {
    render(<ProductForm member={EVERYTHING} categories={[pants]} product={product} />);
    expect(screen.queryByLabelText("Style", { exact: true })).toBeNull();
    expect(screen.queryByText("Sizes")).toBeNull();
    expect(screen.queryByRole("link", { name: "Add colorway" })).toBeNull();
  });

  it("shows the picker, Add colorway and Sizes on a saved product, and Save joins the chosen style", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "p1" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} product={product} style={style} />);
    expect(screen.getByRole("link", { name: "Add colorway" })).toHaveAttribute("href", "/products/new?colorwayOf=p1");
    expect(screen.getByText("Sizes")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Style", { exact: true }), "s1");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(styleActions.addToStyleAction).toHaveBeenCalledWith("p1", "s1");
    expect(router.push).toHaveBeenCalledWith("/products");
  });

  it("a new product gets the picker only, and says sizes come after saving", () => {
    render(<ProductForm member={EVERYTHING} categories={[pants]} style={style} />);
    expect(screen.getByLabelText("Style", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Save the product first, then add its sizes.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add colorway" })).toBeNull();
  });

  it("Add colorway starts from the source and saves through the colorway action", async () => {
    const user = userEvent.setup();
    styleActions.addColorwayAction.mockResolvedValue({ status: "saved", id: "p2", styleId: "s1" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} style={style} colorwayOf={{ sourceId: "p1", name: "Linen pant", brand: "Marlow", categoryId: pantsId }} />);
    expect(screen.getByLabelText("Name")).toHaveValue("Linen pant");
    expect(screen.getByLabelText("Brand")).toHaveValue("Marlow");
    expect(screen.queryByLabelText("Style", { exact: true })).toBeNull();
    await user.type(screen.getByLabelText("Color"), "Olive");
    await user.click(screen.getByRole("button", { name: "Add colorway" }));
    expect(styleActions.addColorwayAction).toHaveBeenCalledWith("p1", expect.objectContaining({ name: "Linen pant", color: "Olive", categoryId: pantsId }));
    expect(actions.saveProduct).not.toHaveBeenCalled();
  });

  it("Add colorway starts at the source's price and sends the typed one", async () => {
    const user = userEvent.setup();
    styleActions.addColorwayAction.mockResolvedValue({ status: "saved", id: "p2", styleId: "s1" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} style={style} colorwayOf={{ sourceId: "p1", name: "Linen pant", brand: null, categoryId: pantsId, priceCents: 4800 }} />);
    expect(screen.getByLabelText("Price")).toHaveValue("48.00");
    await user.type(screen.getByLabelText("Color"), "Olive");
    await user.clear(screen.getByLabelText("Price"));
    await user.type(screen.getByLabelText("Price"), "52");
    await user.click(screen.getByRole("button", { name: "Add colorway" }));
    expect(styleActions.addColorwayAction).toHaveBeenCalledWith("p1", expect.objectContaining({ price: "52" }));
  });
});
