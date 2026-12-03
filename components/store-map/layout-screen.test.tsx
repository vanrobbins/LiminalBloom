import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { fixture, store, zone } from "@/lib/layout/test-layouts";

import { EVERYTHING } from "@/lib/access/test-guard";
import { LayoutScreen } from "./layout-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const props = { storeId: "s", layout: { ...store(), fixtures: [fixture()] }, planograms: {}, looks: {}, save: vi.fn(), fetchLatest: vi.fn() };

describe("LayoutScreen", () => {
  it("has no + Add until you are editing (DECISIONS 11-11)", async () => {
    render(<LayoutScreen member={EVERYTHING} {...props} />);
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("has no Edit without layout.edit", () => {
    render(<LayoutScreen member={{ switches: ["view", "planograms.draft"] }} {...props} />);
    expect(screen.getByRole("heading", { name: "Store layout" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("Edit switches to editing without the panel", async () => {
    render(<LayoutScreen member={EVERYTHING} {...props} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Save and leave" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Add to the map" })).toBeNull();
  });

  it("hands the entry zone to the viewer", () => {
    render(<LayoutScreen member={EVERYTHING} {...props} layout={{ ...store(), zones: [zone()], fixtures: [fixture()] }} initialZone="zone-a" />);
    expect(screen.getByRole("button", { name: "Back to the whole store" })).toBeInTheDocument();
  });

  it("starts over on the entry zone when the same pick arrives again with a new nonce", async () => {
    const layout = { ...store(), zones: [zone()], fixtures: [fixture()] };
    const { rerender } = render(<LayoutScreen member={EVERYTHING} {...props} layout={layout} initialZone="zone-a" nonce="a1" />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Back to the whole store" }));
    expect(screen.queryByRole("button", { name: "Back to the whole store" })).toBeNull();
    rerender(<LayoutScreen member={EVERYTHING} {...props} layout={layout} initialZone="zone-a" nonce="a1" />);
    expect(screen.queryByRole("button", { name: "Back to the whole store" })).toBeNull();
    rerender(<LayoutScreen member={EVERYTHING} {...props} layout={layout} initialZone="zone-a" nonce="b2" />);
    expect(screen.getByRole("button", { name: "Back to the whole store" })).toBeInTheDocument();
  });

  it("while editing, a zone pick's ?zone= and ?n= don't stay in the address (the viewer that drops them isn't there)", async () => {
    const layout = { ...store(), zones: [zone()], fixtures: [fixture()] };
    const { rerender } = render(<LayoutScreen member={EVERYTHING} {...props} layout={layout} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Edit" }));
    window.history.replaceState(null, "", "/layout?zone=zone-a&n=b2&x=1");
    rerender(<LayoutScreen member={EVERYTHING} {...props} layout={layout} initialZone="zone-a" nonce="b2" />);
    expect(window.location.pathname + window.location.search).toBe("/layout?x=1");
  });
});
