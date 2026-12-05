import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { StockLogCard } from "./stock-log-card";

describe("StockLogCard", () => {
  it("is a region named by its title, says the log is not in, and names the week by its Monday", () => {
    render(<StockLogCard stockLog={{ week: "2026-11-30" }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Weekly stock log" })).toBeInTheDocument();
    expect(screen.getByText("Last week's log isn't in yet.")).toBeInTheDocument();
    expect(screen.getByText("Week of Mon, Nov 30")).toBeInTheDocument();
  });

  it("has one link, to upload the log", () => {
    render(<StockLogCard stockLog={{ week: "2026-11-30" }} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([["Upload the log", "/products/stock-log"]]);
  });
});
