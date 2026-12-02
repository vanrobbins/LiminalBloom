import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveProduct: vi.fn(), addCategory: vi.fn(), removeProduct: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
// What Safari hands back: it can't encode WebP, so the photo comes out JPEG.
const resized = vi.hoisted(() => new Blob(["small"], { type: "image/jpeg" }));
vi.mock("@/app/(app)/products/actions", () => actions);
vi.mock("@/app/(app)/products/image-actions", () => ({ uploadProductImage: vi.fn() }));
vi.mock("@/lib/toast", () => toasts);
vi.mock("./resize-image", () => ({ resizeImage: vi.fn(async () => resized) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import type { CategoryRow } from "@/lib/products/queries";

import { EVERYTHING } from "@/lib/access/test-guard";
import { ProductForm } from "./product-form";

const pants: CategoryRow = { id: "6f1c3b4e-8a43-4b8e-9b5d-4f7c2a1e9d10", name: "Pants", sideHungColumns: 1, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 2, foldedRows: 2, sizeRange: "", version: 1, productCount: 0 };

beforeEach(() => vi.clearAllMocks());

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Name"), "High-Rise Pant");
  await user.type(screen.getByLabelText("Style number"), "HRP-01");
  await user.type(screen.getByLabelText("Color"), "Black");
}

describe("ProductForm", () => {
  it("on a phone the Save bar sticks above the fixed bottom tabs, not at the screen edge under them", () => {
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    const bar = screen.getByRole("button", { name: "Add product" }).parentElement!;
    expect(bar.className).toContain("max-md:sticky");
    expect(bar.className).toContain("max-md:bottom-[calc(3.5rem+1px)]");
    expect(bar.className).not.toContain("max-md:bottom-0");
    expect(bar.className).toContain("max-md:z-20");
  });

  it("saves a product with a brand and no style number", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await user.type(screen.getByLabelText("Name"), "Wide-Leg Trouser");
    await user.type(screen.getByLabelText("Brand"), "Marlow");
    await user.type(screen.getByLabelText("Color"), "Cocoa");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({ name: "Wide-Leg Trouser", brand: "Marlow", styleNumber: "" }));
  });

  it("sends the product with its own space and goes back to Products", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    const space = screen.getByRole("group", { name: "Space on the fixture" });
    await user.click(within(space).getByRole("radio", { name: "Different for this product" }));
    await user.click(screen.getByRole("button", { name: "More folded width" }));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({
      name: "High-Rise Pant",
      categoryId: pants.id,
      status: "in_stock",
      sizeRange: null,
      overrides: { side_hung: { columns: 1, rows: 3 }, face_out: { columns: 4, rows: 3 }, folded: { columns: 3, rows: 2 } },
    }));
    expect(router.push).toHaveBeenCalledWith("/products");
  });

  it("uses the category's space by default, in words, and says when different numbers match it", async () => {
    const user = userEvent.setup();
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    const space = screen.getByRole("group", { name: "Space on the fixture" });
    expect(within(space).getByRole("radio", { name: "Same as Pants" })).toBeChecked();
    expect(within(space).getByText("Side-hung: ½ ft wide, 3 rows high")).toBeInTheDocument();
    expect(within(space).queryByRole("group", { name: "Side-hung width" })).toBeNull();
    await user.click(within(space).getByRole("radio", { name: "Different for this product" }));
    expect(within(space).getByText("Same as the category, so nothing to save.")).toBeInTheDocument();
  });

  it("drops the product's own space when it goes back to the category's, keeping the typed numbers until then", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "p" });
    render(
      <ProductForm member={EVERYTHING}
        categories={[pants]}
        product={{ id: "p", name: "A", styleNumber: "A-1", brand: null, color: "Red", sizeRange: "", status: "in_stock", version: 2, statusVersion: 2, categoryId: pants.id, categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid" }}
        overrides={{ side_hung: { columns: 4, rows: 3 } }}
      />,
    );
    const space = screen.getByRole("group", { name: "Space on the fixture" });
    expect(within(space).getByRole("radio", { name: "Different for this product" })).toBeChecked();
    await user.click(within(space).getByRole("radio", { name: "Same as Pants" }));
    await user.click(within(space).getByRole("radio", { name: "Different for this product" }));
    expect(within(space).getByText("Side-hung: 2 ft wide, 3 rows high")).toBeInTheDocument();
    await user.click(within(space).getByRole("radio", { name: "Same as Pants" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(actions.saveProduct).toHaveBeenCalledWith("p", 2, expect.objectContaining({ overrides: { side_hung: null, face_out: null, folded: null } }));
  });

  it("inherits the category's size range, or saves its own from a quick pick", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[{ ...pants, sizeRange: "24–34" }]} />);
    await fillRequired(user);
    const size = screen.getByRole("group", { name: "Size range" });
    expect(within(size).getByText("24–34")).toBeInTheDocument();
    await user.click(within(size).getByRole("radio", { name: "Different for this product" }));
    await user.click(within(size).getByRole("button", { name: "0–14" }));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({ sizeRange: "0–14" }));
  });

  it("shows the server's field errors beside the fields", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "invalid", errors: { styleNumber: "Another product already uses this style number." } });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(screen.getByLabelText("Style number")).toHaveAccessibleDescription(expect.stringContaining("Another product already uses this style number."));
  });

  it("says when another device saved first, and reloads", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "conflict" });
    render(
      <ProductForm member={EVERYTHING}
        categories={[pants]}
        product={{ id: "p", name: "A", styleNumber: "A-1", brand: null, color: "Red", sizeRange: "", status: "in_stock", version: 2, statusVersion: 2, categoryId: pants.id, categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid" }}
        overrides={{}}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(actions.saveProduct).toHaveBeenCalledWith("p", 2, expect.anything());
    expect(router.refresh).toHaveBeenCalled();
  });

  it("asks for a category when there are several, instead of quietly picking the first", async () => {
    const user = userEvent.setup();
    const tees: CategoryRow = { ...pants, id: "0b7f8e2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b", name: "Tees" };
    render(<ProductForm member={EVERYTHING} categories={[pants, tees]} />);
    const select = screen.getByLabelText("Category");
    expect(select).toHaveValue("");
    expect(within(select).getByRole("option", { name: "Choose a category" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Space on the fixture" })).not.toBeInTheDocument();
    await user.selectOptions(select, "Tees");
    expect(screen.getByRole("group", { name: "Space on the fixture" })).toBeInTheDocument();
  });

  it("sends the typed price as text, and blank when none", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    expect(screen.getByLabelText("Price")).toHaveValue("");
    expect(screen.getByLabelText("Price")).toHaveAttribute("placeholder", "48.00");
    expect(screen.getByText("Optional. Retail, in US dollars.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenLastCalledWith(null, null, expect.objectContaining({ price: "" }));
    await user.type(screen.getByLabelText("Price"), "$48.5");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenLastCalledWith(null, null, expect.objectContaining({ price: "$48.5" }));
  });

  it("prefills the price on edit and on Add colorway", () => {
    const row = { id: "p", name: "A", styleNumber: "A-1", brand: null, color: "Red", sizeRange: "", status: "in_stock", version: 2, statusVersion: 2, categoryId: pants.id, categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid", priceCents: 4850 } as const;
    const { unmount } = render(<ProductForm member={EVERYTHING} categories={[pants]} product={row} />);
    expect(screen.getByLabelText("Price")).toHaveValue("48.50");
    unmount();
    render(<ProductForm member={EVERYTHING} categories={[pants]} colorwayOf={{ sourceId: "p", name: "A", brand: null, categoryId: pants.id, priceCents: 29 }} />);
    expect(screen.getByLabelText("Price")).toHaveValue("0.29");
  });

  it("shows the price error beside the field", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "invalid", errors: { price: "Enter a price like 48 or 48.50." } });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    await user.type(screen.getByLabelText("Price"), "abc");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(await screen.findByText("Enter a price like 48 or 48.50.")).toBeInTheDocument();
  });
});
