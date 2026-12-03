import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import NotFound from "./not-found";
import RootError from "./error";

describe("root not-found and error pages", () => {
  it("not-found says one sentence and links Home", () => {
    render(<NotFound />);
    expect(screen.getByText("That page does not exist.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/home");
  });

  it("error shows one sentence and Home, never the message or digest", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<RootError error={Object.assign(new Error("secret detail"), { digest: "abc123" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side.");
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/home");
    expect(screen.queryByText(/secret detail|abc123/)).toBeNull();
  });
});
