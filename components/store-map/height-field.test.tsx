import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { createSession } from "@/lib/layout/session-core";
import { face, fixture, store } from "@/lib/layout/test-layouts";
import type { Fixture } from "@/lib/layout/types";

import { PropertiesPanel } from "./properties-panel";

function panel(over: Partial<Fixture> = {}) {
  const dispatch = vi.fn();
  const f = fixture({ id: "f", type: "wall_bay", name: "Back wall", width: 120, depth: 24, ...over });
  const layout = { ...store(), fixtures: [f], faces: [face({ fixtureId: "f", side: "front" })] };
  render(<PropertiesPanel session={{ ...createSession(layout, false), selection: ["f"] }} dispatch={dispatch} />);
  return dispatch;
}
const set = (height: number | null) => ({ type: "command", command: { type: "updateFixture", id: "f", changes: { height } } });

describe("the Height field", () => {
  it("shows a wall bay's height in feet and inches", () => {
    panel();
    expect(screen.getByRole("textbox", { name: /Height.*feet/i })).toHaveValue("7");
    expect(screen.getByRole("textbox", { name: /Height.*inches/i })).toHaveValue("0");
  });

  it("commits a new height through the fixture update", async () => {
    const dispatch = panel();
    const feet = screen.getByRole("textbox", { name: /Height.*feet/i });
    await userEvent.clear(feet);
    await userEvent.type(feet, "9{Enter}");
    expect(dispatch).toHaveBeenCalledWith(set(108));
  });

  it("refuses a height under 6 in or over 12 ft", async () => {
    const dispatch = panel();
    const feet = screen.getByRole("textbox", { name: /Height.*feet/i });
    await userEvent.clear(feet);
    await userEvent.type(feet, "13{Enter}");
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.getByText(/Between 6″ and 12′/)).toBeInTheDocument();
  });

  it("cannot be cleared on a wall bay, a rack or a frame rack", () => {
    for (const type of ["wall_bay", "rack", "frame_rack"] as const) {
      panel({ type, height: 60 });
      expect(screen.queryByRole("button", { name: "Clear height" })).toBeNull();
      cleanup();
    }
  });

  it("can be cleared on a table, and says so when there is none", async () => {
    const dispatch = panel({ type: "table", height: 30 });
    await userEvent.click(screen.getByRole("button", { name: "Clear height" }));
    expect(dispatch).toHaveBeenCalledWith(set(null));
  });

  it("says no height is set on a fixture with none, and offers nothing to clear", () => {
    panel({ type: "prop", height: null });
    expect(screen.getByText("No height set.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Height.*feet/i })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: /Height.*inches/i })).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear height" })).toBeNull();
  });
});
