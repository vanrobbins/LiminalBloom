import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { face, fixture, store } from "@/lib/layout/test-layouts";

import { FixtureProperties } from "./fixture-properties";
import { RunControls } from "./run-controls";

const rack = (id: string, runIndex: number) => fixture({ id, type: "frame_rack", name: null, x: 100 + runIndex * 48, y: 120, width: 48, depth: 24, runId: "run", runIndex });
const layout = {
  ...store(),
  fixtures: [rack("a", 0), rack("b", 1)],
  faces: ["a", "b"].map((id) => face({ id: `${id}-face`, fixtureId: id, side: "front", columns: 8, rows: 1 })),
  frameRuns: [{ id: "run", name: "Back wall run", startIndex: 0, version: 1 }],
};

describe("RunControls", () => {
  it("opens with the run's Name field, and renaming it dispatches setRunName", async () => {
    const dispatch = vi.fn();
    render(<RunControls layout={layout} rack={layout.fixtures[1]} dispatch={dispatch} />);
    const field = screen.getByRole("textbox", { name: "Run name" });
    expect(field).toHaveValue("Back wall run");
    await userEvent.clear(field);
    await userEvent.type(field, "Window run{Enter}");
    expect(dispatch).toHaveBeenCalledWith({ type: "command", command: { type: "setRunName", runId: "run", name: "Window run" } });
  });

  it("does not offer a bad name", async () => {
    const dispatch = vi.fn();
    render(<RunControls layout={layout} rack={layout.fixtures[0]} dispatch={dispatch} />);
    await userEvent.clear(screen.getByRole("textbox", { name: "Run name" }));
    await userEvent.keyboard("{Enter}");
    expect(screen.getByText("Use 1 to 60 characters.")).toBeInTheDocument();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("a rack in a run lists its run controls before Height", () => {
    render(<FixtureProperties layout={layout} fixture={layout.fixtures[1]} dispatch={() => {}} />);
    const runName = screen.getByRole("textbox", { name: "Run name" });
    const height = screen.getByText("Height");
    expect(runName.compareDocumentPosition(height) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has no Name field for a rack on its own", () => {
    render(<RunControls layout={{ ...layout, fixtures: [fixture({ id: "solo", type: "frame_rack", name: "Solo" })], frameRuns: [] }} rack={fixture({ id: "solo", type: "frame_rack", name: "Solo" })} dispatch={() => {}} />);
    expect(screen.queryByRole("textbox", { name: "Run name" })).toBeNull();
  });
});
