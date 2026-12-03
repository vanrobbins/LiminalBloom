import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Button } from "./button";

describe("Button", () => {
  it("is a plain button by default, so it never submits a form by accident", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
      "type",
      "button",
    );
  });

  it("disables itself and shows the loading text while loading", () => {
    render(
      <Button type="submit" loading loadingText="Signing in…">
        Sign in
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Signing in…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("renders its child link with button styling when asChild", () => {
    render(
      <Button asChild>
        <a href="/sign-in">Sign in</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/sign-in");
    expect(link.className).toContain("min-h-11");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps gold for primary actions: ghost reads in ink, quiet-danger in the danger tone (UX audit U2)", () => {
    render(<Button variant="ghost">Back</Button>);
    expect(screen.getByRole("button", { name: "Back" }).className).not.toContain("brand");
    render(<Button variant="quiet-danger">Delete</Button>);
    const del = screen.getByRole("button", { name: "Delete" }).className;
    expect(del).toContain("text-danger");
    expect(del).not.toContain("underline");
  });

  it("keeps the 44px minimum in every variant", () => {
    for (const variant of ["primary", "secondary", "ghost", "danger", "quiet-danger"] as const) {
      render(<Button variant={variant}>{variant}</Button>);
      expect(screen.getByRole("button", { name: variant }).className, variant).toContain("min-h-11");
    }
  });

  it("is a 44px square with no side padding as an icon button", () => {
    // Side padding would squeeze the icon: a caller's px-0 cannot override
    // the base px-4, since classes are added, never merged.
    render(
      <Button icon aria-label="Switch to dark">
        <svg />
      </Button>,
    );
    const { className } = screen.getByRole("button", { name: "Switch to dark" });
    expect(className).toContain("size-11");
    expect(className).not.toContain("px-4");
  });

  it("keeps a caller's extra classes", () => {
    render(<Button className="w-full">Go</Button>);
    expect(screen.getByRole("button").className).toContain("w-full");
  });
});

describe("Button tooltips (Week 6.5 spec §5.1)", () => {
  it("shows an icon-only button's name as a tooltip on keyboard focus", async () => {
    const user = userEvent.setup();
    render(
      <Button icon aria-label="Zoom in">
        +
      </Button>,
    );
    await user.tab();
    expect(await screen.findByRole("tooltip", { name: "Zoom in" })).toBeInTheDocument();
  });

  it("gives a labelled button no tooltip", () => {
    render(<Button>Save</Button>);
    screen.getByRole("button", { name: "Save" }).focus();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("gives a press feedback, only when motion is allowed", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" }).className).toContain("motion-safe:active:scale-[0.97]");
  });

  it("draws a secondary button's border in the 3:1 control line", () => {
    render(<Button variant="secondary">Cancel</Button>);
    expect(screen.getByRole("button", { name: "Cancel" }).className).toContain("border-line-strong");
  });
});
