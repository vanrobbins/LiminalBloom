import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { SoldOutCard } from "./sold-out-card";

describe("SoldOutCard", () => {
  it("is a region named by its title, with one link to the sold-out products that are on the floor", () => {
    render(<SoldOutCard soldOut={{ onDisplay: 12 }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Sold out" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "12 sold-out products still on display" });
    expect(link).toHaveAttribute("href", "/products?status=sold_out&place=floor");
  });

  it("uses the singular for one", () => {
    render(<SoldOutCard soldOut={{ onDisplay: 1 }} />);
    expect(screen.getByRole("link", { name: "1 sold-out product still on display" })).toBeInTheDocument();
  });

  it("has no see-all link: the row is the way out", () => {
    render(<SoldOutCard soldOut={{ onDisplay: 2 }} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

describe("SoldOutCard parts", () => {
  it("list only: the count and its rows, no on-display line", () => {
    render(<SoldOutCard soldOut={{ list: { count: 2, rows: [{ id: "p1", name: "Denim", color: "Blue" }] } }} />);
    expect(screen.getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["2 products sold out", "/products?status=sold_out"],
      ["Denim · Blue", "/products?status=sold_out&sort=updated&open=p1"],
    ]);
    expect(screen.queryByText(/still on display/)).toBeNull();
  });

  it("both parts: the list first, then the on-display line", () => {
    render(<SoldOutCard soldOut={{ list: { count: 1, rows: [] }, onDisplay: 3 }} />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["1 product sold out", "3 sold-out products still on display"]);
  });
});
