import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProductFacts } from "./product-facts";

describe("ProductFacts", () => {
  it("keeps a style number on one line so it does not break mid-token", () => {
    render(<ProductFacts product={{ brand: null, styleNumber: "E2E-HRP-01", categoryName: "Pants", color: "Black", sizeRange: "", priceCents: null }} />);
    expect(screen.getByText("E2E-HRP-01")).toHaveClass("whitespace-nowrap");
  });
});
