import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlanogramFace } from "@/lib/planograms/types";

import { useAddProduct } from "./use-add-product";

const face = { faceId: "f" } as PlanogramFace;
const hook = () =>
  renderHook(() =>
    useAddProduct({ scope: { faces: [face], isSet: false } as never, face, placements: [], items: [], isEditing: false, builder: {} as never, select: vi.fn(), showFace: vi.fn(), note: vi.fn() }),
  ).result.current;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("focusAdded", () => {
  it("with no tile placed, focus goes back to the control that opened the dialog", () => {
    document.body.innerHTML = '<button aria-label="Add product">Add</button>';
    const opener = document.querySelector<HTMLElement>("button")!;
    opener.focus();
    const add = hook();
    add.remember();
    opener.blur();
    const event = new Event("focus", { cancelable: true });
    add.focusAdded(event);
    expect(event.defaultPrevented).toBe(true);
    expect(opener).toHaveFocus();
  });

  it("finds the Add button again when the remembered element was replaced", () => {
    document.body.innerHTML = '<button id="old">Old</button>';
    document.getElementById("old")!.focus();
    const add = hook();
    add.remember();
    document.body.innerHTML = '<button aria-label="Add product">Add</button>';
    add.focusAdded(new Event("focus", { cancelable: true }));
    expect(document.querySelector("[aria-label='Add product']")).toHaveFocus();
  });

  it("leaves focus to the dialog's default when nothing was remembered", () => {
    const event = new Event("focus", { cancelable: true });
    hook().focusAdded(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
