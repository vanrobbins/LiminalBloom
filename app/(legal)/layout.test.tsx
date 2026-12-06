import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import LegalLayout from "./layout";

describe("the legal layout", () => {
  it("shows the draft note while LEGAL_DRAFT is true, with a way back", () => {
    render(
      <LegalLayout>
        <p>body</p>
      </LegalLayout>,
    );
    expect(screen.getByRole("note")).toHaveTextContent("Draft, under review");
    expect(screen.getByRole("link", { name: /back to liminal bloom/i })).toHaveAttribute("href", "/");
    expect(screen.getByText("body")).toBeInTheDocument();
  });
});
