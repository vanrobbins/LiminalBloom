// The product form's photo and look: the upload, swatch and texture it saves with the product.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveProduct: vi.fn(), addCategory: vi.fn(), removeProduct: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const images = vi.hoisted(() => ({ uploadProductImage: vi.fn() }));
const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
// What Safari hands back: it can't encode WebP, so the photo comes out JPEG.
const resized = vi.hoisted(() => new Blob(["small"], { type: "image/jpeg" }));
vi.mock("@/app/(app)/products/actions", () => actions);
vi.mock("@/app/(app)/products/image-actions", () => images);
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

describe("ProductForm photo and look", () => {
  it("names the uploaded file after the image's real type", async () => {
    const user = userEvent.setup();
    globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    images.uploadProductImage.mockResolvedValue({ status: "saved", imageKey: "k" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    await user.upload(screen.getByLabelText("Choose image"), new File(["big"], "photo.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    const sent = images.uploadProductImage.mock.calls[0][1].get("image") as File;
    expect(sent.name).toBe("image.jpg");
    expect(sent.type).toBe("image/jpeg");
  });

  it("keeps a saved product saved when the image upload fails on the way", async () => {
    const user = userEvent.setup();
    globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    images.uploadProductImage.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    await user.upload(screen.getByLabelText("Choose image"), new File(["big"], "photo.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "error", title: "Saved, but the image wasn't" }));
    expect(toasts.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save" }));
    expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "success", title: "Product added" }));
    expect(router.push).toHaveBeenCalledWith("/products");
  });

  it("saves a picked swatch and texture with the form, and the preview follows them", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    const preview = screen.getByRole("img", { name: "Preview" });
    expect(preview).toHaveAttribute("data-drawing", "pants");
    await user.click(screen.getByRole("radio", { name: "Pick a color" }));
    const hex = screen.getByLabelText("Hex");
    await user.clear(hex);
    await user.type(hex, "#7a2e3b");
    await user.click(within(screen.getByRole("group", { name: "Texture" })).getByRole("button", { name: "Denim" }));
    expect(preview).toHaveAttribute("data-texture", "denim");
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({ swatch: "#7a2e3b", texture: "denim" }));
  });

  it("matches the colour word by default, and saves no swatch", async () => {
    const user = userEvent.setup();
    actions.saveProduct.mockResolvedValue({ status: "saved", id: "new-id" });
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    await fillRequired(user);
    expect(screen.getByRole("radio", { name: "Match the color word" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(actions.saveProduct).toHaveBeenCalledWith(null, null, expect.objectContaining({ swatch: null, texture: "solid" }));
  });
});
