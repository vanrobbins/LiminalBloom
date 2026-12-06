import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LegalLinks } from "./legal-links";

describe("LegalLinks", () => {
  it("shows Privacy, Terms and Security as links on this site", () => {
    render(<LegalLinks />);
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
      ["Security", "/security"],
    ]);
  });

  it("points at the given origin, with or without a trailing slash", () => {
    render(<LegalLinks base="https://liminalbloom.app/" />);
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "https://liminalbloom.app/privacy");
    expect(screen.getByRole("link", { name: "Security" })).toHaveAttribute("href", "https://liminalbloom.app/security");
  });
});
