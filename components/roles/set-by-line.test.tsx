import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SetByLine } from "./set-by-line";

describe("SetByLine", () => {
  it("keeps the link on one line", () => {
    render(<SetByLine company="Acme" linked />);
    expect(screen.getByRole("link", { name: "Set by Acme" }).className).toContain("whitespace-nowrap");
  });
});
