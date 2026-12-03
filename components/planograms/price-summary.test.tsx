import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  it("keeps the figures from shifting as they change, in DM Mono with tabular numbers", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000)]} faces={[face("a", "Top")]} />);
    for (const figure of screen.getAllByText("$10.00")) expect(figure).toHaveClass("font-mono", "tabular-nums");
  });

  it("is hidden when nothing is priced", () => {
    const { container } = render(<PriceSummary items={[item("1", "a", "p", 1)]} faces={[face("a", "Top")]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("labels one face by its name and has no Whole fixture row", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000)]} faces={[face("a", "Top")]} />);
    expect(screen.getByRole("heading", { name: "Top" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Whole fixture" })).not.toBeInTheDocument();
  });

  it("gives the whole fixture and each face their own figures, and says so on a past version", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000), item("2", "b", "q", 1, 3000)]} faces={[face("a", "Left"), face("b", "Right")]} pastVersion />);
    const group = (name: string) => within(screen.getByRole("heading", { name }).parentElement as HTMLElement);
    expect(group("Whole fixture").getAllByText("$20.00")).toHaveLength(2);
    expect(group("Left").getAllByText("$10.00")).toHaveLength(2);
    expect(group("Left").queryByText("$30.00")).not.toBeInTheDocument();
    expect(group("Right").getAllByText("$30.00")).toHaveLength(2);
    expect(screen.getByText("At today's prices")).toBeInTheDocument();
  });

  it("shows No prices for a face with products but none priced, and skips an empty face", () => {
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000), item("2", "b", "q", 1)]} faces={[face("a", "Left"), face("b", "Right"), face("c", "Empty")]} />);
    expect(within(screen.getByRole("heading", { name: "Right" }).parentElement as HTMLElement).getByText("No prices")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Empty" })).not.toBeInTheDocument();
  });

  it("keeps a product's price when another placement of it has none, in either order", () => {
    for (const items of [[item("1", "a", "p", 1, 1000), item("2", "a", "p", 1)], [item("1", "a", "p", 1), item("2", "a", "p", 1, 1000)]]) {
      const { unmount } = render(<PriceSummary items={items} faces={[face("a", "Top")]} />);
      expect(screen.getAllByText("$10.00")).toHaveLength(2);
      unmount();
    }
  });

  it("makes the By space tip a named button that shows the tip on focus", async () => {
    const user = userEvent.setup();
    render(<PriceSummary items={[item("1", "a", "p", 1, 1000)]} faces={[face("a", "Top")]} />);
    const trigger = screen.getByRole("button", { name: "By space" });
    await user.tab();
    expect(trigger).toHaveFocus();
    expect(await screen.findByText("Weighted by the space each product takes on the fixture")).toBeInTheDocument();
  });
});
