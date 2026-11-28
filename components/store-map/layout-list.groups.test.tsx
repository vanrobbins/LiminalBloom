// The layout list's runs and table sets: folds inside zones, their rows and selections.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fixture, store, zone } from "@/lib/layout/test-layouts";

import { LayoutList } from "./layout-list";

beforeEach(() => window.localStorage.clear());

describe("LayoutList runs and table sets", () => {
  const rack = (id: string, name: string, runIndex: number, over = {}) =>
    fixture({ id, name, type: "rack", x: 100 + runIndex * 40, y: 100, zoneId: "zone-a", runId: "run-1", runIndex, ...over });
  const grouped = {
    ...store(),
    zones: [zone(), zone({ id: "zone-b", name: "Back wall", points: [] })],
    fixtures: [
      rack("r2", "Rack 2", 1),
      rack("r1", "Rack 1", 0),
      fixture({ id: "up", name: "Window table", x: 150, y: 150, zoneId: "zone-a" }),
      fixture({ id: "low", name: "Window table, left", x: 100, y: 150, zoneId: "zone-a", tableSetId: "set-1", setSide: "left" }),
    ],
    tableSets: [{ id: "set-1", upperFixtureId: "up", version: 1 }],
    frameRuns: ["Back run", "Floor run"].map((name, i) => ({ id: i ? "run-9" : "run-1", name, startIndex: 0, version: 1 })),
  };

  it("a run is a fold inside its zone, titled by its own name, and its row selects all its racks", async () => {
    const dispatch = vi.fn();
    render(<LayoutList layout={grouped} selection={[]} issues={[]} dispatch={dispatch} storeKey="s" />);
    await userEvent.click(screen.getByRole("button", { name: "Show Front tables" }));
    const run = screen.getByRole("region", { name: /Back run/ });
    expect(within(run).queryByRole("button", { name: /^Rack 1/ })).toBeNull();
    await userEvent.click(within(run).getByRole("button", { name: /^Back run/ }));
    expect(dispatch).toHaveBeenCalledWith({ type: "reveal", id: "r1", ids: ["r1", "r2"] });
    await userEvent.click(within(run).getByRole("button", { name: /Show Back run/ }));
    expect(within(run).getAllByRole("button", { name: /^Rack/ }).map((b) => b.textContent)).toEqual(["Rack 1", "Rack 2"]);
  });

  it("a table set is titled by its upper table: the row selects the upper, the lowers sit inside", async () => {
    const dispatch = vi.fn();
    render(<LayoutList layout={grouped} selection={[]} issues={[]} dispatch={dispatch} storeKey="s" />);
    await userEvent.click(screen.getByRole("button", { name: "Show Front tables" }));
    const set = screen.getByRole("region", { name: /Window table/ });
    expect(within(set).queryByRole("button", { name: /left/ })).toBeNull();
    await userEvent.click(within(set).getByRole("button", { name: /^Window table/ }));
    expect(dispatch).toHaveBeenCalledWith({ type: "reveal", id: "up" });
    await userEvent.click(within(set).getByRole("button", { name: /Show Window table/ }));
    expect(within(set).getByRole("button", { name: /left/ })).toBeInTheDocument();
  });

  it("a map selection inside a run inside a zone opens both folds, and a table set's lower opens its fold", () => {
    const { rerender } = render(<LayoutList layout={grouped} selection={[]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.queryByRole("button", { name: /^Rack 1/ })).toBeNull();
    rerender(<LayoutList layout={grouped} selection={["r2"]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("button", { name: /^Rack 2/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Show Front tables", expanded: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Show Back run/, expanded: true })).toBeInTheDocument();
    rerender(<LayoutList layout={grouped} selection={["low"]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("button", { name: /^Window table, left/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("a run is selected when all its racks are", () => {
    render(<LayoutList layout={grouped} selection={["r1", "r2"]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("button", { name: /^Back run/ })).toHaveAttribute("aria-pressed", "true");
  });

  describe("a run split across two zones", () => {
    const split = { ...grouped, fixtures: [rack("r1", "Rack 1", 0), rack("r2", "Rack 2", 1, { zoneId: "zone-b" })], tableSets: [] };
    const openBoth = () => window.localStorage.setItem("liminal-bloom:open-zones:s", JSON.stringify(["zone-a", "zone-b"]));

    it("each zone's row reveals its own zone's first rack and still selects the whole run", async () => {
      openBoth();
      const dispatch = vi.fn();
      render(<LayoutList layout={split} selection={[]} issues={[]} dispatch={dispatch} storeKey="s" />);
      await userEvent.click(within(screen.getByRole("region", { name: "Back wall" })).getByRole("button", { name: /^Back run/ }));
      expect(dispatch).toHaveBeenLastCalledWith({ type: "reveal", id: "r2", ids: ["r1", "r2"] });
      await userEvent.click(within(screen.getByRole("region", { name: "Front tables" })).getByRole("button", { name: /^Back run/ }));
      expect(dispatch).toHaveBeenLastCalledWith({ type: "reveal", id: "r1", ids: ["r1", "r2"] });
    });

    it("the two copies fold independently", async () => {
      openBoth();
      render(<LayoutList layout={split} selection={[]} issues={[]} dispatch={() => {}} storeKey="s" />);
      const back = within(screen.getByRole("region", { name: "Back wall" }));
      await userEvent.click(back.getByRole("button", { name: /Show Back run/ }));
      expect(screen.getByRole("button", { name: /^Rack 2/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Rack 1/ })).toBeNull();
    });
  });

  it("a selection spanning two zones opens both", () => {
    const spanning = { ...grouped, fixtures: [fixture({ id: "in", zoneId: "zone-a" }), fixture({ id: "far", name: "Far table", zoneId: "zone-b" })], tableSets: [] };
    render(<LayoutList layout={spanning} selection={["in", "far"]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("button", { name: /Table 1/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Far table/ })).toBeInTheDocument();
  });

  it("a selection spanning two runs opens each zone's run", () => {
    const twoRuns = { ...grouped, fixtures: [rack("r1", "Rack 1", 0), rack("r2", "Rack 2", 0, { zoneId: "zone-b", runId: "run-2" })], tableSets: [] };
    render(<LayoutList layout={twoRuns} selection={["r1", "r2"]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("button", { name: /^Rack 1/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Rack 2/ })).toBeInTheDocument();
  });

  it("nested folds sit one heading level under their zone, under the store floor too", () => {
    window.localStorage.setItem("liminal-bloom:open-zones:s", JSON.stringify(["zone-a"]));
    const floor = { ...grouped, fixtures: [...grouped.fixtures, rack("f1", "Rack 9", 0, { zoneId: null, runId: "run-9" })] };
    render(<LayoutList layout={floor} selection={[]} issues={[]} dispatch={() => {}} storeKey="s" />);
    expect(screen.getByRole("heading", { level: 3, name: /^Front tables/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: /^Back run/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: /^Window table/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "On the store floor" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: /^Floor run/ })).toBeInTheDocument();
  });
});
