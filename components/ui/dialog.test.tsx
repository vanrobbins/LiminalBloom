import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./button";
import { Dialog, DialogFooter } from "./dialog";

describe("Dialog", () => {
  it("is named by its title and described by its description", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Delete Front tables?" description="Its 5 fixtures stay on the map.">
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Delete Front tables?" });
    expect(dialog).toHaveAccessibleDescription("Its 5 fixtures stay on the map.");
  });

  it("closes from an × icon button, not a text link (UX audit U1)", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="New category">
        <p>Body</p>
      </Dialog>,
    );
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).not.toHaveTextContent("Close");
    expect(close.querySelector("svg")).not.toBeNull();
  });

  it("closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Set up your store">
        <p>Body</p>
      </Dialog>,
    );
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps the title row and × pinned while a long body scrolls", () => {
    render(<Dialog open onOpenChange={() => {}} title="Share"><p>Body</p></Dialog>);
    const row = screen.getByRole("heading", { name: "Share" }).parentElement!;
    expect(row.className).toContain("sticky");
    expect(row.className).toContain("top-0");
  });

  it("puts focus on a Cancel marked autoFocus inside the footer, beside the danger action", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Delete role?">
        <DialogFooter>
          <Button variant="secondary" autoFocus>Cancel</Button>
          <Button variant="danger">Delete role</Button>
        </DialogFooter>
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Cancel" }).nextElementSibling).toHaveTextContent("Delete role");
  });
});
