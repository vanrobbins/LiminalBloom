import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import SharedNotFound from "./not-found";

describe("shared page's ended view", () => {
  it("says the link has ended, with no hint why", () => {
    render(<SharedNotFound />);
    expect(screen.getByText("This link has ended or was turned off. Ask the person who shared it for a new one.")).toBeInTheDocument();
  });
});
