import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useUndoKeys } from "./use-undo-keys";

function Harness({ enabled = true, travel }: { enabled?: boolean; travel: (direction: "undo" | "redo") => void }) {
  useUndoKeys(enabled, travel);
  return <input aria-label="Name" />;
}

const key = (init: KeyboardEventInit, target: Element | Window = window) => fireEvent.keyDown(target, init);

describe("useUndoKeys", () => {
  it("Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo, Cmd works as Ctrl", () => {
    const travel = vi.fn();
    render(<Harness travel={travel} />);
    key({ key: "z", ctrlKey: true });
    key({ key: "Z", ctrlKey: true, shiftKey: true });
    key({ key: "y", ctrlKey: true });
    key({ key: "z", metaKey: true });
    key({ key: "Z", metaKey: true, shiftKey: true });
    expect(travel.mock.calls.map(([d]) => d)).toEqual(["undo", "redo", "redo", "undo", "redo"]);
  });

  it("ignores Ctrl+Shift+Y, Alt combinations, a bare y and other keys", () => {
    const travel = vi.fn();
    render(<Harness travel={travel} />);
    key({ key: "y", ctrlKey: true, shiftKey: true });
    key({ key: "y", ctrlKey: true, altKey: true });
    key({ key: "y" });
    key({ key: "y", metaKey: true });
    key({ key: "x", ctrlKey: true });
    expect(travel).not.toHaveBeenCalled();
  });

  it("stands down in a text field and when disabled", () => {
    const travel = vi.fn();
    const { getByLabelText, rerender } = render(<Harness travel={travel} />);
    key({ key: "y", ctrlKey: true, bubbles: true }, getByLabelText("Name"));
    expect(travel).not.toHaveBeenCalled();
    rerender(<Harness travel={travel} enabled={false} />);
    key({ key: "y", ctrlKey: true });
    expect(travel).not.toHaveBeenCalled();
  });
});
