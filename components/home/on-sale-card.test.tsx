import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { OnSaleCard } from "./on-sale-card";

describe("OnSaleCard", () => {
  it("is a region named by its title, with the count linking to the on-sale list and each row to its product", () => {
    render(<OnSaleCard onSale={{ count: 2, rows: [{ id: "p1", name: "Denim", color: "Blue" }, { id: "p2", name: "Linen", color: null }] }} />);
    expect(screen.getByRole("heading", { level: 2, name: "On sale" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["2 products on sale", "/products?status=on_sale"],
      ["Denim · Blue", "/products?status=on_sale&sort=updated&open=p1"],
      ["Linen", "/products?status=on_sale&sort=updated&open=p2"],
    ]);
  });

  it("uses the singular for one", () => {
    render(<OnSaleCard onSale={{ count: 1, rows: [] }} />);
    expect(screen.getByRole("link", { name: "1 product on sale" })).toBeInTheDocument();
  });
});
