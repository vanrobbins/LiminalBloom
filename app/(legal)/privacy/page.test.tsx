// privacy page: every section of the draft is there, every gap is a marked Fill, and no placeholder text is left bare.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PrivacyPage from "./page";

describe("/privacy", () => {
  it("has its title and every section heading", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Liminal Bloom Privacy Policy" })).toBeInTheDocument();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "The short version",
      "Who is responsible for what",
      "What we collect",
      "Why we use it",
      "Who helps us run Liminal Bloom (subprocessors)",
      "Cookies and storage",
      "How long we keep it",
      "Your choices and rights",
      "If you're named in someone's schedule or invited",
      "AI features",
      "Security",
      "Children",
      "Where data is processed",
      "Changes",
      "Contact"
    ]);
  });

  it("shows each gap as a Fill and leaves no literal [Van: text", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.querySelectorAll("[data-fill]")).toHaveLength(16);
    expect(container.textContent).not.toContain("[Van:");
    expect(container.textContent).toContain("To fill:");
  });
});

describe("/privacy facts", () => {
  it("shows the version from TERMS_VERSION", async () => {
    const { TERMS_VERSION } = await import("@liminal-bloom/auth/terms");
    render(<PrivacyPage />);
    expect(screen.getByText(new RegExp(`Version ${TERMS_VERSION}`))).toBeInTheDocument();
  });
});
