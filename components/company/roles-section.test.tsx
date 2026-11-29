// /company's Roles section links to /company/roles only for a person in a store: a company-only person has no shell
// for that screen (the page sends them back to /company), so the link is left out.

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RolesSection } from "./roles-section";

describe("RolesSection", () => {
  it("links to the roles screen for a person in a store, by what they may do", () => {
    const { rerender } = render(<RolesSection roles={2} stores={3} canEdit hasStore />);
    expect(screen.getByRole("link", { name: "Manage roles" })).toHaveAttribute("href", "/company/roles");
    rerender(<RolesSection roles={2} stores={3} canEdit={false} hasStore />);
    expect(screen.getByRole("link", { name: "View roles" })).toBeInTheDocument();
  });

  it("shows the counts but no link to a company-only person", () => {
    render(<RolesSection roles={1} stores={0} canEdit hasStore={false} />);
    expect(screen.getByText("1 company-wide role · used in 0 stores")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
