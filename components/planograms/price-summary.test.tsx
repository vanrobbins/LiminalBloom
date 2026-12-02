import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PlanogramFace } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";
import { PriceSummary } from "./price-summary";

const face = (faceId: string, label: string): PlanogramFace => ({ faceId, fixtureId: "t", fixtureName: "Table 1", fixtureType: "table", side: "top", setSide: null, label, columns: 12, rows: 3 });
const item = (id: string, faceId: string, productId: string, colSpan: number, priceCents?: number | null): GridItem => ({
  id, faceId, productId, productName: productId, styleNumber: null, presentation: "folded", pieceCount: 1, col: 0, row: 0, colSpan, rowSpan: 1, imageKey: null, categoryName: "", priceCents,
});

describe("PriceSummary", () => {
  it("shows the average and by-space average, and the partial line", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000), item("2", "a", "q", 3, 2000), item("3", "a", "r", 1)]} faces={[face("a", "Top")]} />);
    expect(screen.getByText("$15.00")).toBeInTheDocument();
    expect(screen.getByText("$17.50")).toBeInTheDocument();
    expect(screen.getByText("2 of 3 products priced")).toBeInTheDocument();
    expect(screen.queryByText("At today's prices")).not.toBeInTheDocument();
  });

  it("is hidden when nothing is priced", () => {
    const { container } = render(<PriceSummary items={[item("1", "a", "p", 1)]} faces={[face("a", "Top")]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists each priced face and says so on a past version", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000), item("2", "b", "q", 1, 3000)]} faces={[face("a", "Left"), face("b", "Right")]} pastVersion />);
    expect(screen.getByRole("heading", { name: "Left" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Right" })).toBeInTheDocument();
    expect(screen.getByText("At today's prices")).toBeInTheDocument();
  });
});
