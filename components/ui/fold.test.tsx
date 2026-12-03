import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Fold } from "./fold";

describe("Fold", () => {
  it("shows one line naming the part and what it is set to, and keeps the rest out of the page", () => {
    render(
      <Fold title="Curve" summary="Straight" open={false} onToggle={vi.fn()}>
        <p>Inside</p>
      </Fold>,
    );
    expect(screen.getByRole("button", { name: "Curve Straight" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Inside")).toBeNull();
  });

  it("shows what is inside when open, and asks to toggle on a press", async () => {
    const onToggle = vi.fn();
    render(
      <Fold title="Curve" open onToggle={onToggle}>
        <p>Inside</p>
      </Fold>,
    );
    const line = screen.getByRole("button", { name: "Curve" });
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Inside")).toBeInTheDocument();
    await userEvent.click(line);
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("lets the summary wrap under the title on a phone instead of clipping it", () => {
    render(<Fold title="Permissions" summary="7 of 10 permissions" open={false} onToggle={vi.fn()}><p>Inside</p></Fold>);
    const summary = screen.getByText("7 of 10 permissions");
    expect(summary.className).toContain("max-sm:basis-full");
    expect(summary.className).not.toMatch(/(^|\s)truncate/);
  });
});
