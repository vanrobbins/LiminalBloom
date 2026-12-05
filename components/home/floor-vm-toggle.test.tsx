import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { FloorVmToggle } from "./floor-vm-toggle";

describe("FloorVmToggle", () => {
  it("marks the shown view and pushes the other one", async () => {
    render(<FloorVmToggle view="vm" />);
    expect(screen.getByRole("button", { name: "VM" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Floor" }));
    expect(push).toHaveBeenCalledWith("/home?view=floor");
  });

  it("explains Floor and VM beside the toggle", async () => {
    render(<FloorVmToggle view="floor" />);
    await userEvent.click(screen.getByRole("button", { name: "What's floor and vm?" }));
    expect(screen.getByText("VM puts My Day first. The Hub opens to VM while you're in your VM time.", { exact: false })).toBeInTheDocument();
  });

  it("does nothing when the shown view is clicked", async () => {
    push.mockClear();
    render(<FloorVmToggle view="floor" />);
    await userEvent.click(screen.getByRole("button", { name: "Floor" }));
    expect(push).not.toHaveBeenCalled();
  });
});
