import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/products/actions", () => ({ saveProduct: vi.fn(), addCategory: vi.fn(), removeProduct: vi.fn() }));
vi.mock("@/app/(app)/products/image-actions", () => ({ uploadProductImage: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import type { CategoryRow } from "@/lib/products/queries";

import { EVERYTHING } from "@/lib/access/test-guard";
import { ProductForm } from "./product-form";

const pants: CategoryRow = { id: "6f1c3b4e-8a43-4b8e-9b5d-4f7c2a1e9d10", name: "Pants", sideHungColumns: 1, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 2, foldedRows: 2, sizeRange: "", version: 1, productCount: 0 };

describe("ProductForm field order", () => {
  it("reads Name, Brand, Style number, Category, Color, Price, Photo, Drawing, Size range, Space, Status, then Save", () => {
    render(<ProductForm member={EVERYTHING} categories={[pants]} />);
    const in_order = [
      screen.getByLabelText("Name"),
      screen.getByLabelText("Brand"),
      screen.getByLabelText("Style number"),
      screen.getByLabelText("Category"),
      screen.getByLabelText("Color"),
      screen.getByLabelText("Price"),
      screen.getByLabelText("Choose image"),
      screen.getByRole("group", { name: /^Drawing/ }),
      screen.getByRole("group", { name: /^Size range/ }),
      screen.getByRole("group", { name: "Space on the fixture" }),
      screen.getByLabelText("Status"),
      screen.getByRole("button", { name: "Add product" }),
    ];
    for (let i = 1; i < in_order.length; i++) {
      expect(in_order[i - 1].compareDocumentPosition(in_order[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `item ${i}`).toBeTruthy();
    }
  });
});
