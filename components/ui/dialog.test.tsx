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

  it("scrolls only the body: the title row and × sit outside the scroll container, so nothing slides under them", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Share" description="This can't be undone.">
        <p>Body</p>
      </Dialog>,
    );
    const row = screen.getByRole("heading", { name: "Share" }).parentElement!;
    const body = screen.getByText("Body").parentElement!;
    expect(body).toHaveAttribute("data-dialog-body");
    expect(body.className).toContain("overflow-y-auto");
    expect(body).toContainElement(screen.getByText("This can't be undone."));
    expect(body).not.toContainElement(row);
    expect(row.className).not.toContain("sticky");
    expect(screen.getByRole("dialog").className).not.toContain("overflow-y-auto");
  });

  it("pins the footer without a negative bottom margin that could hide content", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Delete role?">
        <DialogFooter>
          <Button>Go</Button>
        </DialogFooter>
      </Dialog>,
    );
    const footer = screen.getByRole("button", { name: "Go" }).parentElement!;
    expect(footer.className).toContain("sticky");
    expect(footer.className).not.toMatch(/-mb-|-mt-/);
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
