import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductsActions } from "./products-actions";

const editor = { switches: ["view", "products.edit"] as never };

describe("ProductsActions", () => {
  it("shows Add product for an editor", () => {
    render(<ProductsActions member={editor} />);
    expect(screen.getByRole("link", { name: "Add product" })).toBeInTheDocument();
  });

  it("shows nothing without products.edit", () => {
    const { container } = render(<ProductsActions member={{ switches: ["view"] as never }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing in a company store for someone who can't edit the company's catalog", () => {
    const { container } = render(<ProductsActions member={editor} canEditDefinitions={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links the Weekly stock log for stock.report holders, and for no one else", () => {
    const { rerender } = render(<ProductsActions member={{ switches: ["view", "stock.report"] as never }} />);
    expect(screen.getByRole("link", { name: "Weekly stock log" })).toHaveAttribute("href", "/products/stock-log");
    expect(screen.queryByRole("link", { name: "Add product" })).not.toBeInTheDocument();
    rerender(<ProductsActions member={editor} />);
    expect(screen.queryByRole("link", { name: "Weekly stock log" })).not.toBeInTheDocument();
  });
});
