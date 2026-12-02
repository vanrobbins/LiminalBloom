import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { KeyRow } from "@/lib/planograms/print";

import { ProductKey } from "./product-key";

const row: KeyRow = { cell: "Wall · Front · 1", detail: "2–4 ft from left", product: "Relaxed Straight", style: "410 · Taupe", presentation: "Side-hung", pieces: 3, adjusted: false, soldOut: false };

describe("ProductKey", () => {
  it("keeps all five columns in the table, with the phone-hidden ones shown from sm up and in print", () => {
    render(<ProductKey rows={[row]} label="Key" />);
    const headers = screen.getAllByRole("columnheader");
    expect(headers).toHaveLength(5);
    for (const name of ["Style / colorway", "Presentation"]) {
      const th = screen.getByRole("columnheader", { name });
      expect(th.className).toContain("hidden");
      expect(th.className).toContain("sm:table-cell");
      expect(th.className).toContain("print:table-cell");
    }
    const style = screen.getByText("410 · Taupe").closest("td")!;
    expect(style.className).toContain("sm:table-cell");
    expect(style.className).toContain("print:table-cell");
    const presentation = screen.getByText("Side-hung").closest("td")!;
    expect(presentation.className).toContain("sm:table-cell");
    expect(presentation.className).toContain("print:table-cell");
  });

  it("shows style and presentation as one muted line under the product name on phones, not in print", () => {
    render(<ProductKey rows={[row]} label="Key" />);
    const line = document.querySelector("[data-key-phone-line]") as HTMLElement;
    expect(line).not.toBeNull();
    expect(line.textContent).toBe("Style 410 · Taupe · Side-hung");
    expect(line.className).toContain("sm:hidden");
    expect(line.className).toContain("print:hidden");
    expect(line.closest("td")!.textContent).toContain("Relaxed Straight");
  });

  it("omits the phone line when the row has no style or presentation", () => {
    render(<ProductKey rows={[{ ...row, style: "", presentation: "" }]} label="Key" />);
    expect(document.querySelector("[data-key-phone-line]")).toBeNull();
  });
});
