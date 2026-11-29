import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SHAPES, VIEWS } from "@/lib/products/drawings";

import { ProductDrawing } from "./product-drawing";

describe("ProductDrawing", () => {
  it("renders every shape in every view with a body and details", () => {
    for (const shape of SHAPES) {
      for (const view of VIEWS) {
        const { container, unmount } = render(<ProductDrawing shape={shape} view={view} colorWord="Navy" />);
        const svg = container.querySelector("svg")!;
        expect(svg, `${shape} ${view}`).toHaveAttribute("data-view", view);
        const paths = [...svg.querySelectorAll("path")].map((p) => p.getAttribute("d") ?? "");
        expect(paths.length, `${shape} ${view}`).toBeGreaterThanOrEqual(2);
        for (const d of paths) expect(d.length, `${shape} ${view}`).toBeGreaterThan(10);
        unmount();
      }
    }
  });
});
