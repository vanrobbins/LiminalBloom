// terms page: every section of the draft is there, every gap is a marked Fill, and no placeholder text is left bare.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import TermsPage from "./page";

describe("/terms", () => {
  it("has its title and every section heading", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Liminal Bloom Terms of Service" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "1. Who can use it",
      "2. Stores, companies and roles",
      "3. If you run a store or company",
      "4. Acceptable use",
      "5. Your content",
      "6. AI features",
      "7. The schedule app",
      "8. Email",
      "9. Price",
      "10. Changes and availability",
      "11. Ending",
      "12. Disclaimers",
      "13. Limit of liability",
      "14. Indemnity",
      "15. Law and disputes",
      "16. Everything else"
    ]);
  });

  it("shows each gap as a Fill and leaves no literal [Van: text", () => {
    const { container } = render(<TermsPage />);
    expect(container.querySelectorAll("[data-fill]")).toHaveLength(16);
    expect(container.textContent).not.toContain("[Van:");
    expect(container.textContent).toContain("To fill:");
  });
});
