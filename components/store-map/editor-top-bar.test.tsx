import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { EditorTopBar } from "./editor-top-bar";

const noop = vi.fn();

function bar(inZone: boolean) {
  return render(
    <EditorTopBar
      title="Front tables"
      inZone={inZone}
      status="saved"
      refusal={null}
      leaving={false}
      canUndo={false}
      canRedo={false}
      onDone={noop}
      onLeaveZone={noop}
      onUndo={noop}
      onRedo={noop}
      add={null}
    />,
  );
}

describe("EditorTopBar zone focus", () => {
  it("does not truncate the zone name, so it wraps on a phone", () => {
    bar(true);
    const title = screen.getByRole("heading", { name: "Front tables" });
    expect(title.className).not.toMatch(/(^|\s)truncate(\s|$)/);
    expect(title.className).toMatch(/sm:truncate/);
  });

  it("gives the leave-editor and leave-zone buttons different names", () => {
    bar(true);
    expect(screen.getByRole("button", { name: "Save and leave" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to the whole store" })).toBeInTheDocument();
  });

  it("uses a check for Save and leave, keeping ArrowLeft for the zone back", () => {
    const { container } = bar(true);
    const leave = screen.getByRole("button", { name: "Save and leave" });
    expect(leave.querySelector("svg.lucide-check")).not.toBeNull();
    const back = screen.getByRole("button", { name: "Back to the whole store" });
    expect(back.querySelector("svg.lucide-arrow-left")).not.toBeNull();
    expect(container.querySelectorAll("svg.lucide-arrow-left")).toHaveLength(1);
  });
});
