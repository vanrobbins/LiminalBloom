import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductsActions } from "./products-actions";

describe("ProductsActions: Import products", () => {
  it("links a standalone store's editor to /products/import", () => {
    render(<ProductsActions member={{ switches: ["view", "products.edit"] }} />);
    expect(screen.getByRole("link", { name: "Import products" })).toHaveAttribute("href", "/products/import");
  });
  it("links a company store's catalog editor to the company import", () => {
    render(<ProductsActions member={{ switches: ["view", "products.edit"] }} isCompanyStore />);
    expect(screen.getByRole("link", { name: "Import products" })).toHaveAttribute("href", "/company/catalog/import");
  });
  it("is not there without products.edit or when the definitions are the company's", () => {
    const { rerender } = render(<ProductsActions member={{ switches: ["view", "stock.report"] }} />);
    expect(screen.queryByRole("link", { name: "Import products" })).toBeNull();
    rerender(<ProductsActions member={{ switches: ["view", "products.edit"] }} canEditDefinitions={false} />);
    expect(screen.queryByRole("link", { name: "Import products" })).toBeNull();
  });
});
