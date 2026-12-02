import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import type { GridItem } from "./grid-items";
import { useBuilderKeys } from "./use-builder-keys";

const face = (faceId: string): PlanogramFace => ({ faceId, fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: faceId, columns: 4, rows: 3 });
const [a, b, c] = [face("a"), face("b"), face("c")];
const scopeOf = (isSet = false): PlanogramScope => ({ fixtureId: "r", fixtureName: "Rack 1", isSet, faces: [a, b, c] });
const tile = { id: "t1", faceId: "a", productId: "p", productName: "Tee", col: 0, row: 0, colSpan: 2, rowSpan: 1, presentation: "folded", pieceCount: 1 } as unknown as GridItem;

function setup(over: { enabled?: boolean; isSet?: boolean; face?: PlanogramFace; selectedId?: string | null; items?: GridItem[] } = {}) {
  const calls = { add: vi.fn(), help: vi.fn(), duplicate: vi.fn(), showFace: vi.fn() };
  function Harness() {
    useBuilderKeys({
      enabled: over.enabled ?? true,
      scope: scopeOf(over.isSet),
      face: over.face ?? b,
      items: over.items ?? [tile],
      selectedId: over.selectedId === undefined ? "t1" : over.selectedId,
      showFace: calls.showFace,
      duplicate: calls.duplicate,
      onAdd: calls.add,
      onHelp: calls.help,
    });
    return (
      <>
        <input aria-label="Search" />
        <div role="menu">
          <button type="button">In menu</button>
        </div>
        <div role="dialog">
          <button type="button">In dialog</button>
        </div>
      </>
    );
  }
  const view = render(<Harness />);
  return { calls, ...view };
}
const press = (init: KeyboardEventInit, target: Element | Window = window) => fireEvent.keyDown(target, init);

describe("useBuilderKeys", () => {
  it("A adds without typing the letter; ? opens the shortcuts; Ctrl+D and Cmd+D duplicate the selected tile", () => {
    const { calls } = setup();
    const aKey = new KeyboardEvent("keydown", { key: "a", cancelable: true });
    window.dispatchEvent(aKey);
    expect(aKey.defaultPrevented).toBe(true);
    press({ key: "?", shiftKey: true });
    const d = new KeyboardEvent("keydown", { key: "d", ctrlKey: true, cancelable: true });
    window.dispatchEvent(d);
    press({ key: "d", metaKey: true });
    expect(calls.add).toHaveBeenCalledOnce();
    expect(calls.help).toHaveBeenCalledOnce();
    expect(d.defaultPrevented).toBe(true);
    expect(calls.duplicate).toHaveBeenCalledTimes(2);
    expect(calls.duplicate).toHaveBeenCalledWith(tile);
  });

  it("[ and ] step to the previous and next face and stop at the ends", () => {
    const mid = setup({ face: b });
    press({ key: "[" });
    press({ key: "]" });
    expect(mid.calls.showFace.mock.calls.map(([id]) => id)).toEqual(["a", "c"]);
    mid.unmount();
    const first = setup({ face: a });
    press({ key: "[" });
    expect(first.calls.showFace).not.toHaveBeenCalled();
    first.unmount();
    const last = setup({ face: c });
    press({ key: "]" });
    expect(last.calls.showFace).not.toHaveBeenCalled();
  });

  it("[ and ] do nothing on a table set's combined view", () => {
    const { calls } = setup({ isSet: true });
    press({ key: "]" });
    expect(calls.showFace).not.toHaveBeenCalled();
  });

  it("stand down in a text field, in a dialog and in an open context or dropdown menu", () => {
    const { calls, getByLabelText, getByRole } = setup();
    for (const target of [getByLabelText("Search"), getByRole("button", { name: "In dialog" }), getByRole("button", { name: "In menu" })]) {
      press({ key: "a", bubbles: true }, target);
      press({ key: "?", shiftKey: true, bubbles: true }, target);
      press({ key: "d", ctrlKey: true, bubbles: true }, target);
      press({ key: "]", bubbles: true }, target);
    }
    expect(calls.add).not.toHaveBeenCalled();
    expect(calls.help).not.toHaveBeenCalled();
    expect(calls.duplicate).not.toHaveBeenCalled();
    expect(calls.showFace).not.toHaveBeenCalled();
  });

  it("ignore key repeat, even Ctrl+D (which still stops the bookmark)", () => {
    const { calls } = setup();
    press({ key: "a", repeat: true });
    press({ key: "]", repeat: true });
    press({ key: "?", shiftKey: true, repeat: true });
    const d = new KeyboardEvent("keydown", { key: "d", ctrlKey: true, repeat: true, cancelable: true });
    window.dispatchEvent(d);
    expect(d.defaultPrevented).toBe(true);
    expect(calls.add).not.toHaveBeenCalled();
    expect(calls.showFace).not.toHaveBeenCalled();
    expect(calls.help).not.toHaveBeenCalled();
    expect(calls.duplicate).not.toHaveBeenCalled();
  });

  it("take no modifier: Ctrl+A, Alt+A, Shift+A, Ctrl+K, / and Ctrl+Shift+D do nothing", () => {
    const { calls } = setup();
    press({ key: "a", ctrlKey: true });
    press({ key: "a", altKey: true });
    press({ key: "A", shiftKey: true });
    press({ key: "k", ctrlKey: true });
    press({ key: "/" });
    press({ key: "D", ctrlKey: true, shiftKey: true });
    press({ key: "]", ctrlKey: true });
    expect(calls.add).not.toHaveBeenCalled();
    expect(calls.duplicate).not.toHaveBeenCalled();
    expect(calls.showFace).not.toHaveBeenCalled();
  });

  it("Ctrl+D with nothing selected, or a Quick Adjust's tile, duplicates nothing", () => {
    const none = setup({ selectedId: null });
    press({ key: "d", ctrlKey: true });
    expect(none.calls.duplicate).not.toHaveBeenCalled();
    none.unmount();
    const adjusted = setup({ items: [{ ...tile, adjusted: true }] });
    press({ key: "d", ctrlKey: true });
    expect(adjusted.calls.duplicate).not.toHaveBeenCalled();
  });

  it("does nothing while disabled (read-only, locked, touch)", () => {
    const { calls } = setup({ enabled: false });
    press({ key: "a" });
    press({ key: "d", ctrlKey: true });
    press({ key: "?", shiftKey: true });
    press({ key: "]" });
    expect(calls.add).not.toHaveBeenCalled();
    expect(calls.help).not.toHaveBeenCalled();
    expect(calls.duplicate).not.toHaveBeenCalled();
    expect(calls.showFace).not.toHaveBeenCalled();
  });
});
