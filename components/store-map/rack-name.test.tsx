import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { fixture, store } from "@/lib/layout/test-layouts";

import { RackName } from "./rack-name";

const frameRuns = [{ id: "run", name: "Back wall run", startIndex: 0, version: 1 }];
const layout = { ...store(), frameRuns };
const inRun = (name: string | null) => fixture({ id: "b", type: "frame_rack", name, runId: "run", runIndex: 1 });

describe("RackName", () => {
  it("a rack outside a run has the Name field", async () => {
    const onName = vi.fn();
    render(<RackName layout={layout} fixture={fixture({ name: "Table 1" })} onName={onName} />);
    const field = screen.getByRole("textbox", { name: "Fixture name" });
    await userEvent.clear(field);
    await userEvent.type(field, "Table 9{Enter}");
    expect(onName).toHaveBeenCalledWith("Table 9");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("a rack in a run has no Name field, only a link that opens it", async () => {
    const onName = vi.fn();
    render(<RackName layout={layout} fixture={inRun(null)} onName={onName} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Give this rack its own name" }));
    const field = screen.getByRole("textbox", { name: "Fixture name" });
    expect(field).toHaveValue("Back wall run · 2");
    await userEvent.clear(field);
    await userEvent.type(field, "Mine{Enter}");
    expect(onName).toHaveBeenCalledWith("Mine");
  });

  it("a named rack in a run shows its name and 'Use the run's name', which clears it", async () => {
    const onName = vi.fn();
    render(<RackName layout={layout} fixture={inRun("Corner rack")} onName={onName} />);
    expect(screen.getByRole("textbox", { name: "Fixture name" })).toHaveValue("Corner rack");
    await userEvent.click(screen.getByRole("button", { name: "Use the run's name" }));
    expect(onName).toHaveBeenCalledWith(null);
  });
});
