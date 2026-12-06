// security page: every section of the draft is there, every gap is a marked Fill, and no placeholder text is left bare.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import SecurityPage from "./page";

describe("/security", () => {
  it("has its title and every section heading", () => {
    render(<SecurityPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Security" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "How to report a problem",
      "What is in scope",
      "Good faith",
      "What we protect",
      "For tools that look"
    ]);
  });

  it("shows each gap as a Fill and leaves no literal [Van: text", () => {
    const { container } = render(<SecurityPage />);
    expect(container.querySelectorAll("[data-fill]")).toHaveLength(1);
    expect(container.textContent).not.toContain("[Van:");
    expect(container.textContent).toContain("To fill:");
  });
});
