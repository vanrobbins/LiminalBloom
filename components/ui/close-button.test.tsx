import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CloseButton } from "./close-button";

describe("CloseButton", () => {
  it("is a button named Close, 44 px, ghost, holding an icon", () => {
    render(<CloseButton />);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button).toHaveClass("size-11", "underline");
    expect(button.querySelector("svg")).not.toBeNull();
  });

  it("pulls into the corner of its row by prop", () => {
    render(<CloseButton corner="start-top" />);
    expect(screen.getByRole("button", { name: "Close" })).toHaveClass("-mr-2", "-mt-2");
  });

  it("passes handlers through", async () => {
    const onClick = vi.fn();
    render(<CloseButton onClick={onClick} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Close" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
